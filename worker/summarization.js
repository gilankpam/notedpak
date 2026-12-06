/* eslint-disable no-restricted-globals */
import { AutoTokenizer, AutoModelForCausalLM, TextStreamer, env } from "@huggingface/transformers";
import { loadErrorMessage } from "../lib/offline.js";
import { getNotesModel, tooLongMessage, notesDtype, notesUserMessage, titleMessages } from "../lib/notes-models.js";

env.allowLocalModels = false;

const systemPrompt = "You are a helpful meeting summarization assistant. Provide a concise summary based on the provided transcript.";

// Resolves to whether the GPU has f16 shaders.
async function checkWebGPU() {
  const adapter = typeof navigator !== "undefined" && navigator.gpu ? await navigator.gpu.requestAdapter() : null;
  if (!adapter) throw new Error("WebGPU is not supported by this browser. Local model disabled.");
  return adapter.features.has("shader-f16");
}

// Tokenizer and model load separately so a too-long meeting never downloads the model.
class SummarizationPipeline {
  static tokenizer = null;
  static model = null;
  static tokenizerRepo = "";
  static modelRepo = "";

  static async getTokenizer(repo, progress_callback) {
    if (this.tokenizerRepo !== repo) {
      this.tokenizer = await AutoTokenizer.from_pretrained(repo, { progress_callback });
      this.tokenizerRepo = repo;
    }
    return this.tokenizer;
  }

  static async getModel(repo, dtype, progress_callback) {
    if (this.modelRepo !== repo) {
      await this.model?.dispose();
      this.model = null;
      this.modelRepo = "";
      this.model = await AutoModelForCausalLM.from_pretrained(repo, { dtype, device: "webgpu", progress_callback });
      this.modelRepo = repo;
    }
    return this.model;
  }
}

// Function to generate summary using OpenAI API
async function generateSummaryOpenAI({ transcriptionText, meetingTitle, wantTitle, settings }) {
  self.postMessage({ status: "summarizing_started" }); // OpenAI doesn't have a "thinking" phase in the same way

  const { apiToken, baseUrl, modelName } = settings.llm.openai;

  if (!apiToken) {
    self.postMessage({
      status: "error",
      type: "summarization_error",
      data: "OpenAI API token is not configured.",
    });
    return;
  }

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: notesUserMessage(settings.llm.prompt, meetingTitle, transcriptionText) }
  ];

  // Inform the UI
  self.postMessage({
    status: "update",
    output: "",
    state: 'thinking'
  });

  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiToken}`,
      },
      body: JSON.stringify({
        model: modelName,
        messages: messages,
        stream: true, // Request streaming
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({ message: response.statusText }));
      throw new Error(`OpenAI API Error: ${response.status} ${errorData.message || errorData.error?.message || ''}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let accumulatedChunks = "";
    let fullSummary = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      accumulatedChunks += decoder.decode(value, { stream: true });
      
      // Process server-sent events (SSE)
      let boundary = accumulatedChunks.indexOf('\n\n');
      while (boundary !== -1) {
        const chunk = accumulatedChunks.substring(0, boundary);
        accumulatedChunks = accumulatedChunks.substring(boundary + 2);
        
        if (chunk.startsWith('data: ')) {
          const jsonData = chunk.substring(6);
          if (jsonData.trim() === '[DONE]') {
            break;
          }
          try {
            const parsed = JSON.parse(jsonData);
            if (parsed.choices && parsed.choices[0].delta && parsed.choices[0].delta.content) {
              const content = parsed.choices[0].delta.content;
              fullSummary += content;
              self.postMessage({
                status: "update",
                output: content, // Send delta content for streaming update
                state: "answering", // OpenAI is always in "answering" state from user's perspective
              });
            }
          } catch (e) {
            console.warn("Summarization worker: Could not parse OpenAI stream chunk:", jsonData, e);
          }
        }
        boundary = accumulatedChunks.indexOf('\n\n');
      }
      if (accumulatedChunks.includes('[DONE]')) break; // Ensure loop termination if [DONE] is the last part
    }
    
    if (wantTitle && fullSummary.trim()) {
      // a failed title must never fail the notes
      try {
        const res = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiToken}` },
          body: JSON.stringify({ model: modelName, messages: titleMessages(fullSummary), stream: false }),
          signal: AbortSignal.timeout(15000), // a stalled title must not hold finished notes in "writing"
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        self.postMessage({ status: "title", output: json.choices?.[0]?.message?.content ?? "" });
      } catch (e) {
        console.warn("Summarization worker: title request failed", e);
      }
    }

    self.postMessage({
      status: "summarizing_complete",
      output: fullSummary,
    });

  } catch (e) {
    console.error("OpenAI Summarization Error:", e);
    self.postMessage({
      status: "error",
      type: "summarization_error",
      data: e.toString(),
    });
  }
}

// only download failures get the "not downloaded yet" wording
const onLoadFail = (e) => { throw new Error(loadErrorMessage(e, navigator.onLine), { cause: e }); };

async function generateSummaryLocal({ transcriptionText, meetingTitle, wantTitle, entry, prompt }) {
  try {
    const dtype = notesDtype(entry, await checkWebGPU());
    const progress = (p) => self.postMessage(p);
    const tokenizer = await SummarizationPipeline.getTokenizer(entry.repo, progress).catch(onLoadFail);

    const messages = [
      { role: "system", content: systemPrompt },
      { role: "user", content: notesUserMessage(prompt, meetingTitle, transcriptionText) }
    ];
    const inputs = tokenizer.apply_chat_template(messages, {
      add_generation_prompt: true,
      return_dict: true,
      enable_thinking: false, // forwarded to the chat template; ignored by templates without it
    });

    const tooLong = tooLongMessage(entry, inputs.input_ids.dims.at(-1));
    if (tooLong) {
      self.postMessage({ status: "error", type: "summarization_error", data: tooLong });
      return;
    }

    const model = await SummarizationPipeline.getModel(entry.repo, dtype, progress).catch(onLoadFail);
    await model.generate({ ...tokenizer("x"), max_new_tokens: 1 }); // compile shaders

    self.postMessage({ status: "summarizing_started" });
    self.postMessage({ status: "update", output: "", state: "thinking" });

    let notes = "";
    const streamer = new TextStreamer(tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (output) => { notes += output; self.postMessage({ status: "update", output, state: "answering" }); },
    });

    await model.generate({ ...inputs, do_sample: false, max_new_tokens: 2048, streamer });

    if (wantTitle && notes.trim()) {
      // a failed title must never fail the notes
      try {
        let title = "";
        const titleInputs = tokenizer.apply_chat_template(titleMessages(notes), {
          add_generation_prompt: true,
          return_dict: true,
          enable_thinking: false,
        });
        const titleStreamer = new TextStreamer(tokenizer, {
          skip_prompt: true,
          skip_special_tokens: true,
          callback_function: (output) => { title += output; },
        });
        await model.generate({ ...titleInputs, do_sample: false, max_new_tokens: 24, streamer: titleStreamer });
        self.postMessage({ status: "title", output: title });
      } catch (e) {
        console.warn("Summarization worker: title generation failed", e);
      }
    }
    self.postMessage({ status: "summarizing_complete" });
  } catch (e) {
    self.postMessage({ status: "error", type: "summarization_error", data: e.toString() });
  }
}

async function generateSummary({ transcriptionText, meetingTitle, wantTitle, settings }) {
  if (settings?.llm?.type === "openai") {
    await generateSummaryOpenAI({ transcriptionText, meetingTitle, wantTitle, settings });
  } else {
    await generateSummaryLocal({ transcriptionText, meetingTitle, wantTitle, entry: getNotesModel(settings?.llm?.localModel), prompt: settings.llm.prompt });
  }
}

self.addEventListener("message", async (e) => {
  const { type, data } = e.data;
  if (type === "summarize") generateSummary(data);
  else console.warn("Unknown message type received in summarization worker:", type);
});
