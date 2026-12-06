{{/* Chart name, truncated to the 63 characters Kubernetes names allow. */}}
{{- define "bunqueue-dashboard.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/* Fully qualified app name. */}}
{{- define "bunqueue-dashboard.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{- define "bunqueue-dashboard.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{- define "bunqueue-dashboard.labels" -}}
helm.sh/chart: {{ include "bunqueue-dashboard.chart" . }}
{{ include "bunqueue-dashboard.selectorLabels" . }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{- define "bunqueue-dashboard.selectorLabels" -}}
app.kubernetes.io/name: {{ include "bunqueue-dashboard.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "bunqueue-dashboard.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "bunqueue-dashboard.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/* Image reference: a digest wins over a tag. */}}
{{- define "bunqueue-dashboard.image" -}}
{{- if .Values.image.digest }}
{{- printf "%s@%s" .Values.image.repository .Values.image.digest }}
{{- else }}
{{- printf "%s:%s" .Values.image.repository (default .Chart.AppVersion .Values.image.tag) }}
{{- end }}
{{- end }}

{{/* Secret and key holding the metrics token. */}}
{{- define "bunqueue-dashboard.metricsSecretName" -}}
{{- default (printf "%s-metrics" (include "bunqueue-dashboard.fullname" .)) .Values.metrics.existingSecret }}
{{- end }}

{{- define "bunqueue-dashboard.metricsSecretKey" -}}
{{- if .Values.metrics.existingSecret }}{{ .Values.metrics.existingSecretKey }}{{ else }}metrics-token{{ end }}
{{- end }}

{{/* DASHBOARD_BROKERS value: id=url,id=url. */}}
{{- define "bunqueue-dashboard.brokers" -}}
{{- $entries := list }}
{{- range .Values.brokers }}
{{- $entries = append $entries (printf "%s=%s" .id .url) }}
{{- end }}
{{- join "," $entries }}
{{- end }}

{{/* Fail early on combinations the image would refuse at start. */}}
{{- define "bunqueue-dashboard.validate" -}}
{{- if and .Values.brokers (not .Values.bunqueue.url) }}
{{- fail "brokers needs bunqueue.url: the default broker is served at /api" }}
{{- end }}
{{- if and .Values.metrics.enabled (not .Values.metrics.existingSecret) (not .Values.metrics.token) }}
{{- fail "metrics.enabled needs metrics.token or metrics.existingSecret" }}
{{- end }}
{{- if and .Values.metrics.serviceMonitor.enabled (not .Values.metrics.enabled) }}
{{- fail "metrics.serviceMonitor.enabled needs metrics.enabled" }}
{{- end }}
{{- if lt (int .Values.containerPort) 1024 }}
{{- fail "containerPort must be above 1023: the pod runs as a non-root user without capabilities" }}
{{- end }}
{{- end }}
