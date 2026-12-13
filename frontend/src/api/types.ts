export type Severity = "none" | "low" | "medium" | "high" | "critical";
export type NodeStatus = "normal" | "suspicious" | "threat" | "targeted";

export interface Run {
  id: string; dataset_id: string; created_at: string; source_kind: string; source_name: string;
  n_flows: number; n_anomalies: number; model_trained_at: string;
  summary: { severity: Record<Severity, number>; data_origin: string; has_geo: boolean; has_labels: boolean; has_ips: boolean; has_timestamps: boolean };
}
export interface Totals {
  flows: number; anomalies: number; anomaly_rate: number; critical: number; high: number; medium: number; low: number;
  unique_src_ips: number; unique_dst_ips: number; bytes_total: number; packets_total: number; suspicious_ips: number;
}
export interface TopIp { ip: string; city: string | null; anomalies: number; max_severity: Severity; mean_score: number; bytes_out: number; attack_types: string[] }
export interface Overview {
  run: Run; data_origin: string; totals: Totals; severity: Record<string, number>;
  attack_types: { name: string; count: number }[]; protocols: { name: string; count: number }[];
  top_ports: { port: number; anomalies: number }[]; top_ips: TopIp[];
}
export interface TimelinePoint { t: string; flows: number; anomalies: number; severe: number; bytes: number; packets: number }
export interface Timeline { bucket_minutes: number | null; points: TimelinePoint[]; note?: string }
export interface Reason { feature: string; direction: string; z: number; value: number | null; baseline_median: number | null; baseline_p99: number | null; text: string }
export interface Detection {
  seq: number; flow_id: string; timestamp: string | null; src_ip: string | null; dst_ip: string | null; protocol: string | null;
  dst_port: number; duration: number; total_fwd_packets: number; total_bwd_packets: number; fwd_bytes: number; bwd_bytes: number;
  flow_bytes_per_s: number; flow_packets_per_s: number; syn_flag_count: number;
  src_city: string | null; dst_city: string | null; anomaly_score: number; anomaly_margin: number; is_anomaly: number;
  severity: Severity; attack_type: string | null; attack_confidence: number | null; reasons: Reason[];
  true_label: string | null; true_attack_type: string | null;
}
export interface DetectionPage { run_id: string; total: number; limit: number; offset: number; items: Detection[] }
export interface ReplayItem {
  seq: number; flow_id: string; timestamp: string | null; src_ip: string | null; dst_ip: string | null; src_city: string | null; dst_city: string | null;
  protocol: string | null; dst_port: number; flow_packets_per_s: number; flow_bytes_per_s: number; anomaly_score: number;
  is_anomaly: number; severity: Severity; attack_type: string | null; reasons: Reason[];
}
export interface Replay { run_id: string; items: ReplayItem[]; next_cursor: number; total: number; done: boolean; source: string; data_origin: string }
export interface GlobeNode {
  id: string; name: string; lat: number; lon: number; flows: number; flows_out: number; flows_in: number;
  anomalies_out: number; anomalies_in: number; max_severity_out: Severity; status: NodeStatus; attack_types: Record<string, number>;
}
export interface GlobeArc { from: string; to: string; kind: "normal" | "anomalous"; flows: number; max_severity: Severity; bytes: number; attack_types: string[] }
export interface Globe { run_id: string; available: boolean; nodes: GlobeNode[]; arcs: GlobeArc[]; data_origin: string; note?: string }
export interface TopoNode {
  id: string; role: "external" | "gateway" | "server" | "device"; status: "normal" | "suspicious" | "threat"; under_attack: boolean;
  flows_out: number; flows_in: number; anomalies_out: number; anomalies_in: number; peers: number;
  degree_centrality: number; betweenness: number; pos: [number, number, number];
}
export interface TopoEdge { source: string; target: string; flows: number; anomalies: number; anomalous: boolean; max_severity: Severity; bytes: number; distinct_ports: number; attack_type: string | null }
export interface TopoPath { id: string; nodes: string[]; edges: [string, string][]; attack_types: string[]; flows: number }
export interface Topology {
  run_id: string; available: boolean; nodes: TopoNode[]; edges: TopoEdge[]; paths: TopoPath[]; data_origin: string; note?: string;
  metrics: { nodes?: number; edges?: number; total_nodes_in_data?: number; truncated?: boolean; density?: number; anomalous_edges?: number; most_central?: { id: string; betweenness: number }[] };
}
export type IncidentStatus = "open" | "investigating" | "contained" | "resolved" | "false_positive";
export interface Incident {
  id: number; created_at: string; updated_at: string; title: string; severity: Exclude<Severity, "none">; status: IncidentStatus;
  run_id: string | null; src_ip: string | null; dst_ip: string | null; flow_ids: string[]; description: string; assignee: string | null;
  events?: { ts: string; kind: string; text: string }[];
}
export interface IpDossier {
  ip: string; run_id: string; role: string; geo: { src_city: string; src_lat: number; src_lon: number } | null;
  flows_as_source: number; flows_as_destination: number; anomalies: number; max_severity: Severity; distinct_dst_ports: number;
  distinct_peers: number; bytes_out: number; bytes_in: number; first_seen: string | null; last_seen: string | null;
  attack_types: { name: string; count: number }[]; top_reason_features: { feature: string; count: number }[];
  top_ports: { port: number; flows: number }[]; behaviour_tags: { tag: string; evidence: string }[];
  peers: { ip: string; flows: number; anomalies: number }[]; timeline: { t: string; flows: number; anomalies: number }[];
  flows: Detection[]; incidents: { id: number; title: string; severity: string; status: string }[]; tag_note: string;
}
export interface Metrics {
  trained_at: string; version: string; data_origin: string; source_name: string; note: string;
  split: { train_rows: number; iso_training_rows: number; test_rows: number; test_size: number | null; iso_trained_on_normal_only: boolean };
  isolation_forest: null | {
    precision: number; recall: number; f1: number; false_positive_rate: number; roc_auc: number | null;
    confusion: { tn: number; fp: number; fn: number; tp: number };
    per_attack_recall: Record<string, { support: number; recall: number }>;
  };
  random_forest: null | {
    accuracy: number; macro_f1: number; per_class: Record<string, { precision: number; recall: number; f1: number; support: number }>;
    confusion_matrix: { labels: string[]; matrix: number[][] };
    binary_attack_vs_normal: { precision: number; recall: number; f1: number; false_positive_rate: number } | null;
    feature_importance: { feature: string; importance: number }[];
  };
  score_distribution: Record<string, number>;
  params: { contamination: number; n_estimators: number; train_on_normal_only: boolean; train_classifier: boolean; random_state: number };
}
export interface ModelStatus {
  trained: boolean; trained_at?: string; version?: string; data_origin?: string; source_name?: string; n_train?: number;
  has_classifier?: boolean; has_evaluation?: boolean; params?: Metrics["params"];
}
export interface ReportMeta { id: string; created_at: string; run_id: string; title: string; format: "html" | "json" | "csv"; size_bytes: number }
export interface AppSettings {
  rules: { low_max: number; medium_max: number; high_max: number; strong_z: number; escalate_min_strong: number; reason_z_min: number };
  defaults: AppSettings["rules"]; replay_batch: number; replay_interval_ms: number;
}
export interface DatasetInfo { id: string; filename: string; kind: string; uploaded_at: string; n_rows: number; n_valid: number; n_rejected: number; has_labels: number; has_geo: number }
export interface ValidationReport {
  ok: boolean; n_rows: number; n_valid: number; n_rejected: number; missing_required_columns: string[];
  rejected_by_reason: Record<string, number>; rejected_samples: { csv_line: number; reason: string; column: string }[];
  warnings: string[]; errors: string[]; has_labels: boolean; has_geo: boolean;
}
