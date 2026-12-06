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

/**
 * What Discord says about a webhook, to show before posting. Discord reveals
 * the webhook's name and its channel's id, but not the channel's name.
 */
export async function describeWebhook(webhookUrl: string): Promise<string> {
  try {
    const response = await fetch(webhookUrl);
    if (!response.ok) return "";
    const info = (await response.json()) as {
      name?: string;
      channel_id?: string;
    };
    return [
      info.name && `Webhook: ${info.name}`,
      info.channel_id && `Channel ID: ${info.channel_id}`,
    ]
      .filter(Boolean)
      .join("\n");
  } catch {
    return "";
  }
}

/**
 * Posts the picture to a Discord channel webhook. The board's link is left out
 * because anyone who has it can edit the board.
 */
export async function postToDiscord(
  webhookUrl: string,
  png: Blob,
  title: string,
): Promise<void> {
  const form = new FormData();
  form.append("payload_json", JSON.stringify({ content: `**${title}**` }));
  form.append("files[0]", png, "map.png");
  const response = await fetch(webhookUrl, { method: "POST", body: form });
  if (!response.ok) throw new Error(`Discord answered ${response.status}`);
}
