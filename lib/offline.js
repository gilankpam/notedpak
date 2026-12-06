// A failed model fetch offline is not a bug; say what to do instead of "Failed to fetch".
export function loadErrorMessage(error, online) {
  if (online) return error.message;
  return `This model is not downloaded yet. Connect to the internet once to use it. (${error.message})`;
}
