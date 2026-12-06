const WEBHOOK_KEY = "retro-mind-map:discord-webhook";
const WEBHOOK_PATTERN =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

export function isWebhookUrl(url: string): boolean {
  return WEBHOOK_PATTERN.test(url);
}

export function storedWebhook(): string {
  try {
    return localStorage.getItem(WEBHOOK_KEY) ?? "";
  } catch {
    return "";
  }
}

export function storeWebhook(url: string) {
  try {
    if (url) localStorage.setItem(WEBHOOK_KEY, url);
    else localStorage.removeItem(WEBHOOK_KEY);
  } catch {
    // Not remembered; the user will be asked again next time.
  }
}

/** Posts the picture, with a link back to the board, to a Discord channel webhook. */
export async function postToDiscord(
  webhookUrl: string,
  png: Blob,
  title: string,
  boardUrl: string,
): Promise<void> {
  const form = new FormData();
  form.append(
    "payload_json",
    JSON.stringify({ content: `**${title}**\n${boardUrl}` }),
  );
  form.append("files[0]", png, "map.png");
  const response = await fetch(webhookUrl, { method: "POST", body: form });
  if (!response.ok) throw new Error(`Discord answered ${response.status}`);
}
