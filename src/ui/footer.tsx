import { Text } from "ink";
import React from "react";
import type { RateLimit } from "../api/schemas.js";
import type { StaleReason } from "../core/data.js";
import {
  describeStaleReason,
  formatFreshness,
  formatIndexVersion,
  formatQuota,
  type FooterNotice,
} from "./logic.js";

export interface FooterProps {
  rateLimit: RateLimit | null;
  storedAt: number | null;
  indexVersion: number | null;
  /** Why the models are old; null when they are current. */
  staleReason?: StaleReason | null;
  /** The same for the arena on screen, on the Media tab. */
  arenaStaleReason?: StaleReason | null;
  cacheWriteError?: Error | null;
  /** The key in use is the one from `AA_API_KEY`. */
  keyFromEnv?: boolean;
}

const SEPARATOR = "  ·  ";

function notices(props: FooterProps): FooterNotice[] {
  const keyFromEnv = props.keyFromEnv ?? false;
  const list: FooterNotice[] = [];
  if (props.staleReason != null) {
    const reason = describeStaleReason(props.staleReason, keyFromEnv);
    list.push({ ...reason, text: `${reason.text} — cached data` });
  } else if (props.arenaStaleReason != null) {
    const reason = describeStaleReason(props.arenaStaleReason, keyFromEnv);
    list.push({ ...reason, text: `${reason.text} — cached arena data` });
  }
  if (props.cacheWriteError != null) {
    list.push({ text: "cache not saved — next start fetches again", alert: true });
  }
  return list;
}

export function Footer(props: FooterProps) {
  const now = Date.now();
  const parts = [
    formatQuota(props.rateLimit, now),
    formatFreshness(props.storedAt, now),
    formatIndexVersion(props.indexVersion),
    "Data: Artificial Analysis — artificialanalysis.ai",
  ].filter((part) => part !== "");
  return (
    <Text>
      {notices(props).map((notice) => (
        <React.Fragment key={notice.text}>
          {notice.alert ? (
            <Text color="yellow">{notice.text}</Text>
          ) : (
            <Text dimColor>{notice.text}</Text>
          )}
          <Text dimColor>{SEPARATOR}</Text>
        </React.Fragment>
      ))}
      <Text dimColor>{parts.join(SEPARATOR)}</Text>
    </Text>
  );
}
