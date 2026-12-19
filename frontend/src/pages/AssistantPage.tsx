import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  Cpu,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  askAiCopilotRequest,
  fetchAiClusterInsights,
  fetchAiStatus,
  generateAiAppSpecRequest,
  updateAiConfigRequest,
} from "@/api/endpoints";
import { useAuth } from "@/context/AuthContext";
import { useCluster } from "@/context/ClusterContext";
import { extractApiError } from "@/lib/utils";
import type {
  AIAskResponse,
  AIConfigUpdatePayload,
  AIGenerateSpecResponse,
} from "@/types/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  BlurFade,
  SpotlightCard,
  TelemetryPill,
} from "@/components/ui/react-bits";
import { ErrorState, PageLoadingSkeleton } from "@/components/ui/state-views";
import { useToast } from "@/components/ui/toast";

const QUICK_PROMPTS = [
  "Why are pods failing?",
  "Summarize node capacity and quotas",
  "Audit cluster security and GitOps guardrails",
  "List active deployments and replicas",
];

export function AssistantPage() {
  const { hasRole } = useAuth();
  const isAdmin = hasRole("admin");
  const { selectedClusterId } = useCluster();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [question, setQuestion] = React.useState("");
  const [chatHistory, setChatHistory] = React.useState<AIAskResponse[]>([]);
  const [specPrompt, setSpecPrompt] = React.useState(
    "Deploy a 2 replica nginx web frontend on port 8080"
  );
  const [generatedSpec, setGeneratedSpec] =
    React.useState<AIGenerateSpecResponse | null>(null);

  const [showConfig, setShowConfig] = React.useState(false);
  const [provider, setProvider] =
    React.useState<AIConfigUpdatePayload["provider"]>("gemini");
  const [modelName, setModelName] = React.useState("");
  const [apiBaseUrl, setApiBaseUrl] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");

  const statusQuery = useQuery({
    queryKey: ["ai-status"],
    queryFn: fetchAiStatus,
  });

  const insightsQuery = useQuery({
    queryKey: ["ai-insights", selectedClusterId],
    queryFn: () => fetchAiClusterInsights(selectedClusterId),
    refetchInterval: 20000,
  });

  const configMutation = useMutation({
    mutationFn: () =>
      updateAiConfigRequest({
        provider,
        model: modelName.trim(),
        api_base_url: apiBaseUrl.trim() || null,
        api_key: apiKey.trim() || undefined,
      }),
    onSuccess: (res) => {
      toast({
        title: "LLM provider updated",
        description: `Active engine: ${res.mode} (${res.provider}${
          res.model ? ` / ${res.model}` : ""
        })`,
        variant: "success",
      });
      setApiKey("");
      setShowConfig(false);
      queryClient.invalidateQueries({ queryKey: ["ai-status"] });
      queryClient.invalidateQueries({ queryKey: ["ai-insights"] });
    },
    onError: (err) => {
      toast({
        title: "Failed to configure LLM",
        description: extractApiError(err, "Invalid LLM settings"),
        variant: "error",
      });
    },
  });

  const askMutation = useMutation({
    mutationFn: (q: string) => askAiCopilotRequest(q, selectedClusterId),
    onSuccess: (res) => {
      setChatHistory((prev) => [res, ...prev.slice(0, 5)]);
      setQuestion("");
    },
    onError: (err) => {
      toast({
        title: "Copilot request failed",
        description: extractApiError(err, "Unable to analyze cluster state"),
        variant: "error",
      });
    },
  });

  const specMutation = useMutation({
    mutationFn: (prompt: string) => generateAiAppSpecRequest(prompt),
    onSuccess: (res) => {
      setGeneratedSpec(res);
      toast({
        title: "Safe application spec drafted",
        description: `Drafted ${res.spec.name} (${res.spec.image})`,
        variant: "success",
      });
    },
    onError: (err) => {
      toast({
        title: "Spec generation failed",
        description: extractApiError(err, "Unable to generate spec"),
        variant: "error",
      });
    },
  });

  if (insightsQuery.isLoading) return <PageLoadingSkeleton rows={5} />;
  if (insightsQuery.error || !insightsQuery.data) {
    return (
      <ErrorState
        message={extractApiError(insightsQuery.error, "Failed to load AI insights")}
        onRetry={() => insightsQuery.refetch()}
      />
    );
  }

  const insights = insightsQuery.data;
  const aiStatus = statusQuery.data;

  const handleAsk = (text?: string) => {
    const query = (text ?? question).trim();
    if (query.length < 2 || askMutation.isPending) return;
    askMutation.mutate(query);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <BlurFade>
        <SpotlightCard>
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <div className="monument-facet flex h-11 w-12 shrink-0 items-center justify-center bg-primary/15 text-primary">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-lg font-bold uppercase tracking-wide">
                    AI &amp; ML Cluster Copilot
                  </h2>
                  <TelemetryPill
                    label="ENGINE"
                    value={
                      aiStatus?.mode === "sklearn-ml+llm"
                        ? `SKLEARN ML + ${aiStatus.provider.toUpperCase()} (${
                            aiStatus.model ?? "LLM"
                          })`
                        : "SKLEARN ML ENGINE"
                    }
                    tone="ember"
                  />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {insights.summary}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-center">
              <div className="rounded-xl border border-primary/35 bg-primary/10 px-4 py-2 text-center">
                <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                  Health Score
                </p>
                <p className="font-mono text-2xl font-extrabold text-primary">
                  {insights.health_score}/100
                </p>
              </div>
              {isAdmin && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowConfig((v) => !v)}
                >
                  <Settings2 className="h-3.5 w-3.5" />
                  {showConfig ? "Hide LLM Setup" : "Connect LLM"}
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => insightsQuery.refetch()}
                disabled={insightsQuery.isFetching}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${
                    insightsQuery.isFetching ? "animate-spin" : ""
                  }`}
                />
                Scan
              </Button>
            </div>
          </div>
        </SpotlightCard>
      </BlurFade>

      {/* Admin Runtime LLM Provider Setup */}
      {isAdmin && showConfig && (
        <Card className="border-primary/40">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Settings2 className="h-4 w-4 text-primary" />
              Connect Generative LLM (Optional Hybrid Mode)
            </CardTitle>
            <CardDescription>
              Local scikit-learn ML models run automatically. Connect Gemini, Groq, OpenAI, or local Ollama to synthesize rich natural-language responses.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-xs sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="llm-provider">Provider</Label>
              <select
                id="llm-provider"
                value={provider}
                onChange={(e) =>
                  setProvider(e.target.value as AIConfigUpdatePayload["provider"])
                }
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs font-mono"
              >
                <option value="gemini">Google Gemini</option>
                <option value="groq">Groq</option>
                <option value="openai">OpenAI</option>
                <option value="ollama">Ollama (Local)</option>
                <option value="auto">Auto Detect</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="llm-model">Model (optional default)</Label>
              <Input
                id="llm-model"
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                placeholder="e.g. gemini-2.5-flash / llama3.2"
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="llm-key">API Key (leave blank for Ollama)</Label>
              <Input
                id="llm-key"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIza... / gsk_... / sk-..."
                className="h-9 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="llm-url">Custom Base URL (optional)</Label>
              <div className="flex gap-2">
                <Input
                  id="llm-url"
                  value={apiBaseUrl}
                  onChange={(e) => setApiBaseUrl(e.target.value)}
                  placeholder="http://host.docker.internal:11434/v1"
                  className="h-9 font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={() => configMutation.mutate()}
                  disabled={configMutation.isPending}
                  className="h-9 shrink-0"
                >
                  Save
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Active ML Models & IsolationForest Anomaly Telemetry */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardContent className="flex items-start gap-3 p-4 text-xs">
            <Activity
              className={`mt-0.5 h-4 w-4 shrink-0 ${
                insights.anomaly.anomaly_detected
                  ? "text-destructive"
                  : "text-emerald-400"
              }`}
            />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-semibold uppercase text-primary">
                  Telemetry Anomaly Detector ({insights.anomaly.model})
                </span>
                <Badge
                  variant={insights.anomaly.anomaly_detected ? "danger" : "secondary"}
                  className="text-[10px]"
                >
                  {insights.anomaly.anomaly_detected ? "ANOMALY DETECTED" : "NOMINAL"}
                </Badge>
              </div>
              <p className="text-muted-foreground">{insights.anomaly.summary}</p>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardContent className="space-y-2 p-4 text-xs">
            <div className="flex items-center gap-2 font-mono font-semibold uppercase text-primary">
              <Cpu className="h-4 w-4" />
              Active In-Process ML Pipelines
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(aiStatus?.ml_models ?? []).map((m) => (
                <Badge key={m} variant="outline" className="font-mono text-[10px]">
                  {m}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Copilot Q&A Panel */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Bot className="h-4 w-4 text-primary" />
              Ask Cluster Copilot
            </CardTitle>
            <CardDescription>
              Uses scikit-learn TF-IDF+LogReg intent classification and live telemetry (plus optional LLM synthesis).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk();
              }}
              className="flex gap-2"
            >
              <Input
                aria-label="Ask AI cluster question"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask e.g. Why are pods failing? or Check node capacity..."
              />
              <Button
                type="submit"
                disabled={askMutation.isPending || question.trim().length < 2}
              >
                <Send className="h-3.5 w-3.5" />
                {askMutation.isPending ? "Analyzing..." : "Ask"}
              </Button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleAsk(chip)}
                  className="rounded-full border border-border/80 bg-muted/40 px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                >
                  {chip}
                </button>
              ))}
            </div>

            {chatHistory.length > 0 ? (
              <div className="space-y-3 pt-1">
                {chatHistory.map((item, idx) => (
                  <div
                    key={`${item.question}-${idx}`}
                    className="rounded-xl border border-primary/25 bg-muted/20 p-3.5 text-xs space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-primary">
                        Q: {item.question}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          intent: {item.detected_intent} (
                          {Math.round(item.intent_confidence * 100)}%)
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">
                          {item.engine_mode}
                        </Badge>
                      </div>
                    </div>
                    <p className="leading-relaxed text-foreground">{item.answer}</p>
                    {item.suggested_actions.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.suggested_actions.map((act) => (
                          <Button
                            key={`${act.route}-${act.label}`}
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-7 gap-1 text-[11px]"
                          >
                            <Link to={act.route}>
                              {act.label}
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
                Pick a quick prompt above or type any question about your active cluster.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Prioritized Smart Findings */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldAlert className="h-4 w-4 text-primary" />
              AI Cluster Findings ({insights.findings.length})
            </CardTitle>
            <CardDescription>
              Automated triage prioritized by availability, ML anomaly detection, and security impact.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {insights.findings.map((f, idx) => (
              <div
                key={`${f.title}-${idx}`}
                className="rounded-lg border bg-muted/20 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{f.title}</span>
                  <Badge
                    variant={
                      f.severity === "critical"
                        ? "danger"
                        : f.severity === "warning"
                        ? "outline"
                        : "secondary"
                    }
                    className="uppercase text-[10px]"
                  >
                    {f.severity}
                  </Badge>
                </div>
                <p className="text-muted-foreground">{f.evidence}</p>
                <p className="text-foreground/90">
                  <span className="font-mono text-primary">Fix:</span> {f.recommendation}
                </p>
                {f.target_route && (
                  <Link
                    to={f.target_route}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline"
                  >
                    Open module <ArrowRight className="h-3 w-3" />
                  </Link>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Natural-Language Spec Generator */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-sm">
            <Wand2 className="h-4 w-4 text-primary" />
            Natural-Language Workload Spec Generator
          </CardTitle>
          <CardDescription>
            Describe an application in plain English to generate a guardrail-validated Kubernetes Deployment spec via ML profile classification or configured LLM.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (specPrompt.trim().length >= 4) {
                specMutation.mutate(specPrompt.trim());
              }
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <Input
              aria-label="Describe application to generate spec"
              value={specPrompt}
              onChange={(e) => setSpecPrompt(e.target.value)}
              placeholder="e.g. Deploy a 3 replicas python api named billing-api on port 8000 with 512Mi memory"
            />
            <Button
              type="submit"
              disabled={specMutation.isPending || specPrompt.trim().length < 4}
              className="shrink-0"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {specMutation.isPending ? "Generating..." : "Generate Safe Spec"}
            </Button>
          </form>

          {generatedSpec && (
            <div className="grid gap-4 rounded-xl border border-primary/30 bg-muted/20 p-4 lg:grid-cols-12">
              <div className="space-y-2 text-xs lg:col-span-5">
                <p className="font-mono text-[11px] font-semibold uppercase text-primary">
                  Guardrail Rationale ({generatedSpec.engine_mode})
                </p>
                <ul className="space-y-1.5">
                  {generatedSpec.rationale.map((line) => (
                    <li key={line} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
                <div className="pt-2">
                  <Button asChild size="sm" variant="outline">
                    <Link to="/applications">
                      Deploy on Applications Page <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>

              <div className="lg:col-span-7">
                <pre className="max-h-64 overflow-auto rounded-lg border bg-background p-3 font-mono text-xs">
                  {JSON.stringify(generatedSpec.spec, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
