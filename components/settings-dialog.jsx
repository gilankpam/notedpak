import { useState, useEffect } from "react";
import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { ASR_MODELS, getAsrModel } from "@/lib/asr-models";
import { DEFAULT_SETTINGS, LOCAL_NOTES_MODELS, loadSettings, saveSettings, checkWebGPU } from "@/lib/settings";

const performanceColors = {
  Lightest: "text-green-600 bg-green-600/10",
  Light: "text-blue-600 bg-blue-600/10",
  Heavy: "text-orange-600 bg-orange-600/10",
  Heaviest: "text-red-600 bg-red-600/10",
};

export function SettingsDialog() {
  const [open, setOpen] = useState(false);
  const [isWebGPUSupported, setIsWebGPUSupported] = useState(null);
  const [isWebGPUCheckComplete, setIsWebGPUCheckComplete] = useState(false);
  const [webGPUCheckMessage, setWebGPUCheckMessage] = useState("");

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);

  useEffect(() => {
    let active = true; // To prevent state updates on unmounted component

    const checkWebGPUAndLoadSettings = async () => {
      setIsWebGPUCheckComplete(false); // Reset check status on open

      const gpu = await checkWebGPU();
      const currentSettings = loadSettings();

      // Local model needs WebGPU; fall back to OpenAI if it is chosen but unsupported
      if (!gpu.ok && currentSettings.llm.type === "local") {
        currentSettings.llm.type = "openai";
      }

      if (active) {
        setIsWebGPUSupported(gpu.ok);
        setWebGPUCheckMessage(gpu.message);
        setIsWebGPUCheckComplete(true);
        setSettings(currentSettings);
      }
    };

    if (open) {
      checkWebGPUAndLoadSettings();
    }

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const updateSTTSettings = (field, value) => {
    setSettings((prev) => ({
      ...prev,
      stt: {
        ...prev.stt,
        [field]: value,
      },
    }));
  };

  const updateLLMSettings = (field, value) => {
    setSettings((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        [field]: value,
      },
    }));
  };

  const updateOpenAISettings = (field, value) => {
    setSettings((prev) => ({
      ...prev,
      llm: {
        ...prev.llm,
        openai: {
          ...prev.llm.openai,
          [field]: value,
        },
      },
    }));
  };

  const handleSave = () => {
    saveSettings(settings);
    // You could also show a toast notification here
    setOpen(false);
  };

  const handleCancel = () => {
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="icon" className="ml-auto">
          <Settings className="h-4 w-4" />
          <span className="sr-only">Open settings</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Configure your speech-to-text and language model settings.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="stt" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="stt">Speech-to-Text</TabsTrigger>
            <TabsTrigger value="llm">Language Model</TabsTrigger>
          </TabsList>

          <TabsContent value="stt" className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="asr-model">Speech Recognition Model</Label>
              <Select
                value={settings.stt.model}
                onValueChange={(value) => updateSTTSettings("model", value)}
              >
                <SelectTrigger id="asr-model">
                  <SelectValue placeholder="Select a model">
                    {settings.stt.model &&
                      (() => {
                        const selectedModel = getAsrModel(settings.stt.model);
                        return (
                          <div className="flex items-center gap-2">
                            <span className="font-medium">
                              {selectedModel.label}
                            </span>
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${performanceColors[selectedModel.performance]}`}
                            >
                              {selectedModel.performance}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {selectedModel.size}
                            </span>
                          </div>
                        );
                      })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ASR_MODELS.map((model) => (
                    <SelectItem
                      key={model.id}
                      value={model.id}
                      className="py-3"
                    >
                      <div className="flex flex-col gap-1">
                        <div className="font-medium text-sm">{model.label}</div>
                        <div className="flex items-center gap-2 text-xs">
                          <span
                            className={`font-semibold px-2 py-0.5 rounded-full ${performanceColors[model.performance]}`}
                          >
                            {model.performance}
                          </span>
                          <span className="text-muted-foreground">
                            {model.size}
                          </span>
                          {!model.multilingual && (
                            <span className="text-muted-foreground">
                              · English only
                            </span>
                          )}
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="enable-diarization"
                  checked={settings.stt.enableDiarization}
                  onCheckedChange={(checked) =>
                    updateSTTSettings("enableDiarization", checked)
                  }
                />

                <Label htmlFor="enable-diarization">
                  Enable Speaker Diarization
                </Label>
              </div>
              <div className="ml-6 space-y-1">
                <p className="text-sm text-amber-600 dark:text-amber-400">
                  ⚠️ Diarization is experimental and may not be reliable
                </p>
                <p className="text-sm text-muted-foreground">
                  Uses significantly more computational resources and processing
                  time
                </p>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="llm" className="space-y-4">
            <div className="space-y-4">
              <Label>Model Type</Label>
              <RadioGroup
                value={settings.llm.type}
                onValueChange={(value) => updateLLMSettings("type", value)}
                className="flex flex-col space-y-3"
              >
                <div className="flex items-center space-x-2">
                  <RadioGroupItem
                    value="local"
                    id="local"
                    disabled={!isWebGPUSupported && isWebGPUCheckComplete}
                  />

                  <Label
                    htmlFor="local"
                    className={
                      !isWebGPUSupported && isWebGPUCheckComplete
                        ? "text-muted-foreground"
                        : ""
                    }
                  >
                    Local Model
                  </Label>
                </div>
                {isWebGPUCheckComplete && !isWebGPUSupported && (
                  <p className="ml-6 text-sm text-destructive">
                    {webGPUCheckMessage ||
                      "Local model disabled due to WebGPU unavailability."}
                  </p>
                )}

                {settings.llm.type === "local" &&
                  isWebGPUSupported &&
                  isWebGPUCheckComplete && (
                    <div className="ml-6 space-y-2">
                      <Label htmlFor="local-model">Select Local Model</Label>
                      <Select
                        value={settings.llm.localModel}
                        onValueChange={(value) =>
                          updateLLMSettings("localModel", value)
                        }
                        disabled={!isWebGPUSupported} // Double ensure disabled
                      >
                        <SelectTrigger id="local-model">
                          <SelectValue placeholder="Select a local model" />
                        </SelectTrigger>
                        <SelectContent>
                          {LOCAL_NOTES_MODELS.map((model) => (
                            <SelectItem key={model.id} value={model.id}>
                              {model.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                {/* Show this section if local is selected but WebGPU is not supported, to inform user */}
                {settings.llm.type === "local" &&
                  !isWebGPUSupported &&
                  isWebGPUCheckComplete && (
                    <div className="ml-6 space-y-2">
                      <p className="text-sm text-muted-foreground">
                        Local model selection is unavailable.
                      </p>
                    </div>
                  )}

                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="openai" id="openai" />

                  <Label htmlFor="openai">OpenAI Model</Label>
                </div>

                {settings.llm.type === "openai" && (
                  <div className="ml-6 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="api-token">API Token</Label>
                      <Input
                        id="api-token"
                        type="password"
                        placeholder="Enter your OpenAI API token"
                        value={settings.llm.openai.apiToken}
                        onChange={(e) =>
                          updateOpenAISettings("apiToken", e.target.value)
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="base-url">Base URL</Label>
                      <Input
                        id="base-url"
                        placeholder="https://api.openai.com/v1"
                        value={settings.llm.openai.baseUrl}
                        onChange={(e) =>
                          updateOpenAISettings("baseUrl", e.target.value)
                        }
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="model-name">Model Name</Label>
                      <Input
                        id="model-name"
                        placeholder="gpt-4"
                        value={settings.llm.openai.modelName}
                        onChange={(e) =>
                          updateOpenAISettings("modelName", e.target.value)
                        }
                      />
                    </div>
                  </div>
                )}
              </RadioGroup>
            </div>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end space-x-2 pt-4">
          <Button variant="outline" onClick={handleCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save Settings</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
