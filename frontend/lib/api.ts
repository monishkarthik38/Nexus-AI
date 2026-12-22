export const AUTH_MODE = process.env.NEXT_PUBLIC_AUTH_MODE || "development";
const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

let supabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient {
  if (!supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error("Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
    supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  }
  return supabase;
}

export const auth = {
  async getSession() {
    if (AUTH_MODE === "development") return null;
    const { data, error } = await getSupabase().auth.getSession();
    if (error) throw error;
    return data.session;
  },
  async signIn(email: string, password: string) {
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
  },
  async resetPassword(email: string) {
    const redirectTo = typeof window === "undefined" ? undefined : `${window.location.origin}/reset-password`;
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  },
  async updatePassword(password: string) {
    const { error } = await getSupabase().auth.updateUser({ password });
    if (error) throw error;
  },
  async signUp(email: string, password: string) {
    const { error } = await getSupabase().auth.signUp({ email, password });
    if (error) throw error;
  },
  async signOut() {
    const { error } = await getSupabase().auth.signOut();
    if (error) throw error;
  },
  onChange(callback: (session: Session | null) => void) {
    if (AUTH_MODE === "development") return { unsubscribe() {} };
    return getSupabase().auth.onAuthStateChange((_event, session) => callback(session)).data.subscription;
  },
};

async function authHeaders(): Promise<HeadersInit> {
  const authMode = process.env.NEXT_PUBLIC_AUTH_MODE || "development";
  if (authMode === "development") return { "X-Dev-User": process.env.NEXT_PUBLIC_DEVELOPMENT_USER_ID || "default_user" };
  const session = await auth.getSession();
  if (!session?.access_token) throw new Error("Please sign in to continue.");
  return { Authorization: `Bearer ${session.access_token}` };
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  new Headers(await authHeaders()).forEach((value, key) => headers.set(key, value));
  return fetch(`${API_BASE_URL}${path}`, { ...init, headers });
}

async function getResponseErrorDetail(response: Response): Promise<string | undefined> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return undefined;
  }

  if (typeof payload !== "object" || payload === null || !("detail" in payload)) {
    return undefined;
  }

  const { detail } = payload;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail)) {
    const messages: string[] = [];
    for (const item of detail) {
      if (
        typeof item === "object" &&
        item !== null &&
        "msg" in item &&
        typeof item.msg === "string" &&
        item.msg.trim()
      ) {
        messages.push(item.msg);
      }
    }
    if (messages.length > 0) {
      return messages.join("; ");
    }
  }

  return undefined;
}

async function requestJson<T>(path: string, init: RequestInit, errorMessage: string): Promise<T> {
  const response = await request(path, init);
  if (!response.ok) {
    const error = await response.json().catch(() => ({ detail: errorMessage }));
    throw new Error(error.detail || errorMessage);
  }
  return response.json();
}

export async function getDocumentPreviewUrl(documentId: string): Promise<string> {
  const response = await request(`/api/documents/${encodeURIComponent(documentId)}/preview`);
  if (!response.ok) throw new Error("Could not load evidence preview");
  return URL.createObjectURL(await response.blob());
}

export async function getVideoFramePreviewUrl(documentId: string, timestamp: string): Promise<string> {
  const response = await request(`/api/documents/${encodeURIComponent(documentId)}/frames/${encodeURIComponent(timestamp)}/preview`);
  if (!response.ok) throw new Error("Could not load video frame preview");
  return URL.createObjectURL(await response.blob());
}

export interface Citation {
  source_id: string;
  document_id?: string;
  document_name: string;
  page_number: number;
  excerpt: string;
  locator_type?: "page" | "image" | "video_frame" | string;
  locator_value?: string | null;
}

export interface EvidenceClaim {
  text: string;
  source_ids: string[];
}

export type EvidenceLabel = "supports" | "contradicts" | "insufficient";

export interface EvidenceAnnotationSummary {
  total: number;
  labels: Record<EvidenceLabel, number>;
  documents: {
    document_id: string;
    filename: string;
    count: number;
    labels: Record<EvidenceLabel, number>;
  }[];
}

export interface DocumentItem {
  id: string;
  job_id?: string;
  filename: string;
  status: "processing" | "ready" | "failed";
  media_type?: "pdf" | "image" | "video";
  page_count: number;
  duration_seconds?: number | null;
  file_size: number;
  error_message?: string;
  created_at: string;
}

export interface IngestionJobStatus {
  job_id: string;
  document_id: string;
  status: "queued" | "running" | "completed" | "failed";
  attempts: number;
  last_error?: string | null;
  updated_at: string;
}

export interface ChatResponse {
  conversation_id: string;
  query: string;
  response_language: string;
  answer: string;
  citations: Citation[];
  claims: EvidenceClaim[];
  confidence: string;
  has_knowledge_gap: boolean;
  retrieved_chunks_count: number;
  activity_logs: string[];
}

export interface ReportCitation {
  source_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  excerpt: string;
  locator_type: string;
  locator_value?: string | null;
}

export interface ReportSection {
  section_id: string;
  title: string;
  content: string;
  citations: ReportCitation[];
  confidence: string;
  has_knowledge_gap: boolean;
}

export interface ResearchReport {
  id: string;
  report_type: "executive_dossier" | "study_guide";
  title: string;
  topic: string;
  document_ids: string[];
  document_names: string[];
  sections: ReportSection[];
  created_at: string;
}

export interface ResearchReportSummary {
  id: string;
  report_type: "executive_dossier" | "study_guide";
  title: string;
  topic: string;
  document_names: string[];
  section_count: number;
  citation_count: number;
  created_at: string;
}

export type EvidenceRelation = "supports" | "contradicts" | "qualifies" | "uncertain";
export type ClaimReviewDecision = "accepted" | "rejected" | "needs_revision";

export interface ResearchCollection {
  id: string;
  name: string;
  description?: string | null;
  document_count: number;
  created_at: string;
}

export interface CollectionPaper {
  document_id: string;
  filename: string;
  media_type: string;
  page_count: number;
  added_at: string;
}

export interface CollectionPassage {
  source_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  locator_type: string;
  locator_value?: string | null;
  excerpt: string;
}

export interface ClaimEvidenceLink {
  id: string;
  source_id: string;
  document_id: string;
  document_name: string;
  page_number: number;
  locator_type: string;
  locator_value?: string | null;
  relation: EvidenceRelation;
  source_excerpt: string;
  rationale?: string | null;
  created_at: string;
}

export interface ClaimReview {
  id: string;
  reviewer_id: string;
  decision: ClaimReviewDecision;
  note?: string | null;
  created_at: string;
}

export interface LedgerClaim {
  id: string;
  statement: string;
  review_status: "pending" | ClaimReviewDecision;
  created_at: string;
  updated_at: string;
  evidence: ClaimEvidenceLink[];
  reviews: ClaimReview[];
}

export interface ComparisonCandidate {
  claim_id: string;
  claim: string;
  relation: EvidenceRelation;
  rationale: string;
  evidence: ComparisonPassage[];
}

export interface ComparisonSuggestionReview {
  id: string;
  reviewer_id: string;
  decision: "recorded" | "dismissed";
  note?: string | null;
  created_at: string;
}

export interface ComparisonPassage extends CollectionPassage {
  review?: ComparisonSuggestionReview | null;
}

export interface EvidenceComparison {
  run_id: string;
  created_at: string;
  collection_id: string;
  document_id: string;
  document_name: string;
  total_claims: number;
  offset: number;
  limit: number;
  next_offset?: number | null;
  comparisons: ComparisonCandidate[];
}

export interface ComparisonRunSummary {
  run_id: string;
  document_id: string;
  document_name: string;
  total_claims: number;
  offset: number;
  limit: number;
  comparison_count: number;
  created_at: string;
}

export interface ClaimDiscoveryReview {
  id: string;
  candidate_id: string;
  reviewer_id: string;
  decision: "recorded" | "dismissed";
  claim_id?: string | null;
  note?: string | null;
  created_at: string;
}

export interface DiscoveredClaimCandidate {
  candidate_id: string;
  statement: string;
  rationale: string;
  evidence: CollectionPassage[];
  review?: ClaimDiscoveryReview | null;
}

export interface ClaimDiscoveryRun {
  run_id: string;
  created_at: string;
  collection_id: string;
  document_id: string;
  document_name: string;
  total_passages: number;
  passage_count: number;
  offset: number;
  limit: number;
  next_offset?: number | null;
  duplicate_count: number;
  candidates: DiscoveredClaimCandidate[];
}

export interface ClaimDiscoveryRunSummary {
  run_id: string;
  document_id: string;
  document_name: string;
  total_passages: number;
  passage_count: number;
  candidate_count: number;
  duplicate_count: number;
  created_at: string;
}

export interface WatchedClaim {
  id: string;
  claim_id: string;
  claim: string;
  scope_document_ids: string[];
  active: boolean;
  last_reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvidenceWatchAlert {
  id: string;
  watched_claim_id: string;
  claim_id: string;
  claim: string;
  document_id: string;
  document_name: string;
  source_id: string;
  page_number: number;
  locator_type: string;
  locator_value?: string | null;
  relation: EvidenceRelation;
  rationale: string;
  source_excerpt: string;
  state: "pending" | "confirmed" | "dismissed" | "more_evidence";
  review_note?: string | null;
  reviewed_at?: string | null;
  created_at: string;
}

export interface ConversationHistory {
  conversation_id: string;
  title: string;
  created_at: string;
  messages: {
    id: string;
    role: "user" | "assistant";
    content: string;
    citations?: Citation[];
    created_at: string;
  }[];
}

export interface HealthStatus {
  status: string;
  [key: string]: unknown;
}

export const api = {
  async getHealth(): Promise<HealthStatus> {
    const res = await request("/health");
    if (!res.ok) throw new Error("Health check failed");
    return res.json();
  },

  async getDocuments(): Promise<DocumentItem[]> {
    const res = await request("/api/documents");
    if (!res.ok) throw new Error("Failed to fetch documents");
    return res.json();
  },

  async getIngestionStatus(documentId: string): Promise<IngestionJobStatus> {
    const res = await request(`/api/documents/${encodeURIComponent(documentId)}/ingestion`);
    if (!res.ok) throw new Error("Failed to fetch ingestion status");
    return res.json();
  },

  async uploadDocument(file: File): Promise<DocumentItem> {
    const formData = new FormData();
    formData.append("file", file);
    const res = await request("/api/documents", {
      method: "POST",
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Upload failed" }));
      throw new Error(err.detail || "Upload failed");
    }
    return res.json();
  },

  async deleteDocument(id: string): Promise<void> {
    const res = await request(`/api/documents/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete document");
  },

  async sendChat(
    query: string,
    conversationId?: string,
    documentIds?: string[]
  ): Promise<ChatResponse> {
    const res = await request("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        conversation_id: conversationId,
        document_ids: documentIds && documentIds.length > 0 ? documentIds : undefined,
      }),
    });
    if (!res.ok) {
      const detail = await getResponseErrorDetail(res);
      const status = `${res.status}${res.statusText ? ` ${res.statusText}` : ""}`;
      throw new Error(detail || `Chat request failed (HTTP ${status}).`);
    }
    return res.json();
  },

  async getResearchReports(): Promise<ResearchReportSummary[]> {
    const res = await request("/api/reports");
    if (!res.ok) throw new Error("Failed to load research dossiers");
    return res.json();
  },

  async getResearchCollections(): Promise<ResearchCollection[]> {
    return requestJson(
      "/api/research-collections",
      {},
      "Could not load research collections"
    );
  },

  async createResearchCollection(name: string, description?: string): Promise<ResearchCollection> {
    return requestJson(
      "/api/research-collections",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      },
      "Could not create research collection"
    );
  },

  async getCollectionDocuments(collectionId: string): Promise<CollectionPaper[]> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/documents`,
      {},
      "Could not load papers in this collection"
    );
  },

  async addDocumentToCollection(collectionId: string, documentId: string): Promise<void> {
    await requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/documents`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: documentId }),
      },
      "Could not add paper to collection"
    );
  },

  async getCollectionPassages(
    collectionId: string,
    documentId: string,
    offset = 0,
    limit = 50
  ): Promise<CollectionPassage[]> {
    const query = new URLSearchParams({
      document_id: documentId,
      offset: String(offset),
      limit: String(limit),
    });
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/passages?${query}`,
      {},
      "Could not load source passages"
    );
  },

  async getCollectionClaims(collectionId: string): Promise<LedgerClaim[]> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claims`,
      {},
      "Could not load claims"
    );
  },

  async createEvidenceClaim(
    collectionId: string,
    statement: string,
    sourceId: string,
    relation: EvidenceRelation,
    rationale?: string
  ): Promise<LedgerClaim> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claims`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          statement,
          evidence: [{ source_id: sourceId, relation, rationale }],
        }),
      },
      "Could not save claim"
    );
  },

  async compareCollectionClaims(
    collectionId: string,
    documentId: string,
    offset = 0,
    limit = 10
  ): Promise<EvidenceComparison> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/compare`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: documentId, offset, limit }),
      },
      "Could not compare paper with collection claims"
    );
  },

  async getComparisonRuns(
    collectionId: string,
    offset = 0,
    limit = 20
  ): Promise<ComparisonRunSummary[]> {
    const query = new URLSearchParams({
      offset: String(offset),
      limit: String(limit),
    });
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/comparison-runs?${query}`,
      {},
      "Could not load comparison history"
    );
  },

  async getComparisonRun(
    collectionId: string,
    runId: string
  ): Promise<EvidenceComparison> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/comparison-runs/${encodeURIComponent(runId)}`,
      {},
      "Could not load comparison run"
    );
  },

  async discoverClaims(
    collectionId: string,
    documentId: string,
    offset = 0,
    limit = 20
  ): Promise<ClaimDiscoveryRun> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/discover-claims`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: documentId, offset, limit }),
      },
      "Could not discover claims in this paper"
    );
  },

  async getClaimDiscoveryRuns(
    collectionId: string,
    offset = 0,
    limit = 20
  ): Promise<ClaimDiscoveryRunSummary[]> {
    const query = new URLSearchParams({
      offset: String(offset),
      limit: String(limit),
    });
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claim-discovery-runs?${query}`,
      {},
      "Could not load claim discovery history"
    );
  },

  async getClaimDiscoveryRun(
    collectionId: string,
    runId: string
  ): Promise<ClaimDiscoveryRun> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claim-discovery-runs/${encodeURIComponent(runId)}`,
      {},
      "Could not load claim discovery run"
    );
  },

  async reviewDiscoveredClaim(
    collectionId: string,
    runId: string,
    candidateId: string,
    decision: "recorded" | "dismissed",
    note?: string
  ): Promise<ClaimDiscoveryReview> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claim-discovery-runs/${encodeURIComponent(runId)}/reviews`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate_id: candidateId, decision, note }),
      },
      "Could not save claim discovery review"
    );
  },

  async watchClaim(
    collectionId: string,
    claimId: string,
    scopeDocumentIds: string[] = []
  ): Promise<WatchedClaim> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claims/${encodeURIComponent(claimId)}/watch`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope_document_ids: scopeDocumentIds }),
      },
      "Could not save watched claim"
    );
  },

  async unwatchClaim(collectionId: string, claimId: string): Promise<void> {
    await requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claims/${encodeURIComponent(claimId)}/watch`,
      { method: "DELETE" },
      "Could not stop watching claim"
    );
  },

  async getWatchedClaims(collectionId: string): Promise<WatchedClaim[]> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/watches`,
      {},
      "Could not load watched claims"
    );
  },

  async getWatchAlerts(
    collectionId: string,
    state?: "pending" | "confirmed" | "dismissed" | "more_evidence"
  ): Promise<EvidenceWatchAlert[]> {
    const query = state ? `?state=${encodeURIComponent(state)}` : "";
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/watch-alerts${query}`,
      {},
      "Could not load watch alerts"
    );
  },

  async reviewWatchAlert(
    collectionId: string,
    alertId: string,
    state: "confirmed" | "dismissed" | "more_evidence",
    note?: string
  ): Promise<EvidenceWatchAlert> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/watch-alerts/${encodeURIComponent(alertId)}/review`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ state, note }),
      },
      "Could not review watch alert"
    );
  },

  async reviewComparisonSuggestion(
    collectionId: string,
    runId: string,
    claimId: string,
    sourceId: string,
    decision: "recorded" | "dismissed",
    note?: string
  ): Promise<ComparisonSuggestionReview> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/comparison-runs/${encodeURIComponent(runId)}/reviews`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claim_id: claimId, source_id: sourceId, decision, note }),
      },
      "Could not save comparison review"
    );
  },

  async addEvidenceToClaim(
    collectionId: string,
    claimId: string,
    sourceId: string,
    relation: EvidenceRelation,
    rationale?: string
  ): Promise<ClaimEvidenceLink[]> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claims/${encodeURIComponent(claimId)}/evidence`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          evidence: [{ source_id: sourceId, relation, rationale }],
        }),
      },
      "Could not record evidence link"
    );
  },

  async reviewEvidenceClaim(
    collectionId: string,
    claimId: string,
    decision: ClaimReviewDecision,
    note?: string
  ): Promise<ClaimReview> {
    return requestJson(
      `/api/research-collections/${encodeURIComponent(collectionId)}/claims/${encodeURIComponent(claimId)}/reviews`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note }),
      },
      "Could not save claim review"
    );
  },

  async createResearchReport(
    topic: string,
    documentIds: string[],
    reportType: ResearchReport["report_type"] = "executive_dossier"
  ): Promise<ResearchReport> {
    const res = await request("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ topic, document_ids: documentIds, report_type: reportType }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Dossier generation failed" }));
      throw new Error(err.detail || "Dossier generation failed");
    }
    return res.json();
  },

  async getResearchReport(id: string): Promise<ResearchReport> {
    const res = await request(`/api/reports/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error("Failed to load research dossier");
    return res.json();
  },

  async downloadResearchReportPdf(id: string): Promise<Blob> {
    const res = await request(`/api/reports/${encodeURIComponent(id)}/pdf`);
    if (!res.ok) throw new Error("Failed to download research dossier");
    return res.blob();
  },

  async submitEvidenceLabel(sourceId: string, claim: string, label: EvidenceLabel): Promise<{ id: string; label: EvidenceLabel; document_id: string }> {
    const res = await request("/api/evidence-annotations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_id: sourceId, claim, label }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Could not save evidence label" }));
      throw new Error(err.detail || "Could not save evidence label");
    }
    return res.json();
  },

  async getEvidenceAnnotationSummary(): Promise<EvidenceAnnotationSummary> {
    const res = await request("/api/evidence-annotations/summary");
    if (!res.ok) throw new Error("Could not load annotation progress");
    return res.json();
  },

  async exportEvidenceDatasets(testDocumentIds: string[]): Promise<{ train_jsonl: string; test_jsonl: string; train_examples: number; test_examples: number; train_documents: number; test_documents: number }> {
    const res = await request("/api/evidence-annotations/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ test_document_ids: testDocumentIds }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: "Could not export labeled examples" }));
      throw new Error(err.detail || "Could not export labeled examples");
    }
    return res.json();
  },

  async getConversations(): Promise<{ id: string; title: string; created_at: string }[]> {
    const res = await request("/api/chat/conversations");
    if (!res.ok) throw new Error("Failed to list conversations");
    return res.json();
  },

  async getConversation(id: string): Promise<ConversationHistory> {
    const res = await request(`/api/chat/${id}`);
    if (!res.ok) throw new Error("Failed to get conversation");
    return res.json();
  },

  async deleteConversation(id: string): Promise<void> {
    const res = await request(`/api/chat/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete conversation");
  },

  async runEvaluation(documentIds?: string[]) {
    const res = await request("/api/evaluation/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        document_ids: documentIds,
      }),
    });
    if (!res.ok) throw new Error("Failed to trigger evaluation");
    return res.json();
  },
};
