import type { ApifyReaListingRecord } from "@/lib/apify/types";
import { loadComparableSearchThroughCache } from "@/lib/apify/comparableSearchCache";

const DEFAULT_API_HOST = "api.apify.com";
const DEFAULT_REA_ACTOR_ID = "qBUaDtdr6kYSBZE8J";
const DEFAULT_REA_MAX_LISTINGS = 50;
const DEFAULT_REA_MAX_DATASET_ITEMS = 100;
const DEFAULT_REA_TIMEOUT_MS = 240_000;
const DEFAULT_REA_MAX_REQUEST_RETRIES = 2;
const DEFAULT_REA_MAX_CONCURRENCY = 10;

// The actor duplicates the complete REA detail response under
// `withIdsResponse`. All current parsers use the flattened fields below or
// the canonical `listing` object, so do not download that duplicate envelope.
export const APIFY_REA_DATASET_FIELDS = [
  "source",
  "country",
  "listingId",
  "title",
  "propertyType",
  "channel",
  "status",
  "price",
  "address",
  "latitude",
  "longitude",
  "modifiedDate",
  "suburb",
  "postcode",
  "state",
  "bedrooms",
  "bathrooms",
  "carSpaces",
  "landSize",
  "floorArea",
  "soldDate",
  "dateSold",
  "description",
  "isRent",
  "isBuy",
  "url",
  "images",
  "agents",
  "originalSearchUrl",
  "listing",
].join(",");

export function getApifyApiKey() {
  return process.env.APIFY_API_KEY?.trim() ?? "";
}

export function getApifyReaActorId() {
  return process.env.APIFY_REA_ACTOR_ID?.trim() || DEFAULT_REA_ACTOR_ID;
}

export function getApifyReaMaxListings() {
  const configured = Number(process.env.APIFY_REA_MAX_LISTINGS);
  if (Number.isFinite(configured) && configured > 0) {
    return Math.min(Math.round(configured), DEFAULT_REA_MAX_LISTINGS);
  }
  return DEFAULT_REA_MAX_LISTINGS;
}

function getApifyReaTimeoutMs() {
  const configured = Number(process.env.APIFY_REA_TIMEOUT_MS);
  if (Number.isFinite(configured) && configured > 0) {
    return configured;
  }
  return DEFAULT_REA_TIMEOUT_MS;
}

export function hasApifyReaConfig() {
  return Boolean(getApifyApiKey());
}

export async function scrapeApifyReaListingUrl(
  listingUrl: string,
): Promise<ApifyReaListingRecord | null> {
  const records = await scrapeApifyReaListingUrls([listingUrl]);
  return records[0] ?? null;
}

export async function scrapeApifyReaListingUrls(
  listingUrls: string[],
): Promise<ApifyReaListingRecord[]> {
  return scrapeApifyReaUrls({
    startUrls: listingUrls,
    maxItems: listingUrls.length,
    includeDetails: true,
  });
}

export async function scrapeApifyReaRentSearch({
  searchUrl,
  maxItems,
  includeSurroundingSuburbs,
  datasetItemLimit,
}: {
  searchUrl: string;
  maxItems?: number;
  includeSurroundingSuburbs?: boolean;
  datasetItemLimit?: number;
}): Promise<ApifyReaListingRecord[]> {
  return scrapeApifyReaRentSearchUrls({
    searchUrls: [searchUrl],
    maxItems,
    includeSurroundingSuburbs,
    datasetItemLimit,
  });
}

export async function scrapeApifyReaRentSearchUrls({
  searchUrls,
  maxItems,
  includeSurroundingSuburbs = false,
  datasetItemLimit,
}: {
  searchUrls: string[];
  maxItems?: number;
  includeSurroundingSuburbs?: boolean;
  datasetItemLimit?: number;
}): Promise<ApifyReaListingRecord[]> {
  const normalizedMaxItems = Math.min(
    Math.max(1, Math.round(maxItems ?? getApifyReaMaxListings())),
    DEFAULT_REA_MAX_LISTINGS,
  );
  const normalizedDatasetItemLimit = datasetItemLimit == null
    ? null
    : Math.min(
        Math.max(1, Math.round(datasetItemLimit)),
        DEFAULT_REA_MAX_DATASET_ITEMS,
      );

  return loadComparableSearchThroughCache({
    request: {
      provider: "apify_rea",
      actorId: getApifyReaActorId(),
      startUrls: searchUrls,
      maxItems: normalizedMaxItems,
      includeSurroundingSuburbs,
      datasetItemLimit: normalizedDatasetItemLimit,
      datasetFields: APIFY_REA_DATASET_FIELDS,
    },
    loader: () => scrapeApifyReaUrls({
      startUrls: searchUrls,
      maxItems: normalizedMaxItems,
      includeSurroundingSuburbs,
      datasetItemLimit: normalizedDatasetItemLimit ?? undefined,
    }),
  });
}

async function scrapeApifyReaUrls({
  startUrls,
  maxItems,
  includeDetails = false,
  includeSurroundingSuburbs = false,
  datasetItemLimit,
}: {
  startUrls: string[];
  maxItems?: number;
  includeDetails?: boolean;
  includeSurroundingSuburbs?: boolean;
  datasetItemLimit?: number;
}): Promise<ApifyReaListingRecord[]> {
  const apiKey = getApifyApiKey();
  if (!apiKey) {
    throw new Error("Apify is not configured");
  }

  const actorId = getApifyReaActorId();
  const timeoutMs = getApifyReaTimeoutMs();
  const timeoutSec = Math.max(1, Math.ceil(timeoutMs / 1000));
  const requestedItemsPerUrl = Math.min(
    maxItems ?? getApifyReaMaxListings(),
    DEFAULT_REA_MAX_LISTINGS,
  );
  const resultLimit = datasetItemLimit == null
    ? requestedItemsPerUrl
    : Math.min(
        Math.max(1, Math.round(datasetItemLimit)),
        DEFAULT_REA_MAX_DATASET_ITEMS,
      );
  const maxItemsPerUrl = datasetItemLimit == null
    ? requestedItemsPerUrl
    : Math.max(
        1,
        Math.min(
          requestedItemsPerUrl,
          Math.floor(resultLimit / Math.max(1, startUrls.length)),
        ),
      );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs + 15_000);
  let runId: string | null = null;

  try {
    const startResponse = await fetch(
      `https://${DEFAULT_API_HOST}/v2/acts/${actorId}/runs?token=${encodeURIComponent(apiKey)}&timeout=${timeoutSec}`,
      {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startUrls,
          maxItems: maxItemsPerUrl,
          flattenOutput: true,
          includeSurroundingSuburbs,
          minConcurrency: 1,
          maxConcurrency: DEFAULT_REA_MAX_CONCURRENCY,
          maxRequestRetries: DEFAULT_REA_MAX_REQUEST_RETRIES,
          ...(includeDetails ? { includeDetails: true } : {}),
        }),
      },
    );
    const startText = await startResponse.text();
    if (!startResponse.ok) {
      throw new Error(
        `Unable to start Apify REA scrape (${startResponse.status}): ${startText.slice(0, 240)}`,
      );
    }

    const started = JSON.parse(startText) as {
      data?: { id?: string; defaultDatasetId?: string; status?: string };
    };
    runId = started.data?.id ?? null;
    if (!runId) {
      throw new Error("Apify REA scrape did not return a run ID.");
    }

    const deadline = Date.now() + timeoutMs;
    let datasetId = started.data?.defaultDatasetId;

    while (Date.now() < deadline) {
      const runResponse = await fetch(
        `https://${DEFAULT_API_HOST}/v2/actor-runs/${runId}?token=${encodeURIComponent(apiKey)}`,
        { signal: controller.signal },
      );
      const runText = await runResponse.text();
      if (!runResponse.ok) {
        throw new Error(
          `Unable to check Apify REA scrape (${runResponse.status}): ${runText.slice(0, 240)}`,
        );
      }

      const runPayload = JSON.parse(runText) as {
        data?: {
          status?: string;
          statusMessage?: string;
          defaultDatasetId?: string;
        };
      };
      const status = runPayload.data?.status;
      datasetId = runPayload.data?.defaultDatasetId ?? datasetId;

      if (status === "SUCCEEDED") {
        if (!datasetId) {
          throw new Error("Apify REA scrape completed without a dataset ID.");
        }

        const datasetUrl = new URL(
          `https://${DEFAULT_API_HOST}/v2/datasets/${datasetId}/items`,
        );
        datasetUrl.searchParams.set("token", apiKey);
        datasetUrl.searchParams.set("clean", "true");
        datasetUrl.searchParams.set("format", "json");
        datasetUrl.searchParams.set("limit", String(resultLimit));
        datasetUrl.searchParams.set("fields", APIFY_REA_DATASET_FIELDS);

        const datasetResponse = await fetch(datasetUrl, {
          signal: controller.signal,
        });
        const datasetText = await datasetResponse.text();
        if (!datasetResponse.ok) {
          throw new Error(
            `Unable to read Apify REA results (${datasetResponse.status}): ${datasetText.slice(0, 240)}`,
          );
        }

        const parsed = JSON.parse(datasetText) as unknown;
        if (!Array.isArray(parsed)) {
          throw new Error("Apify REA scrape returned an unexpected payload.");
        }
        return parsed as ApifyReaListingRecord[];
      }

      if (
        status === "FAILED" ||
        status === "ABORTED" ||
        status === "TIMED-OUT"
      ) {
        const detail = runPayload.data?.statusMessage?.trim();
        throw new Error(
          `Apify REA scrape ${status.toLowerCase()}${detail ? `: ${detail}` : ""}`,
        );
      }

      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }

    throw new Error(`Apify REA scrape timed out after ${timeoutSec} seconds.`);
  } finally {
    clearTimeout(timeout);
    if (controller.signal.aborted && runId) {
      await fetch(
        `https://${DEFAULT_API_HOST}/v2/actor-runs/${runId}/abort?token=${encodeURIComponent(apiKey)}`,
        { method: "POST" },
      ).catch(() => undefined);
    }
  }
}
