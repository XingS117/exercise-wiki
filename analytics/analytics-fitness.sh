#!/bin/bash
# 生成 fitness.xingshuwen.com 的 GoAccess 健康报告和第一方页面浏览快照。
# --recent: 24h/7d/30d，每 15 分钟运行；--all: 包含累计口径，每日 00:05 运行。
DIR=/var/www/analytics.xingshuwen.com/reports
MODE="${1:---recent}"
EVENTS_LOG=/var/log/nginx/fitness.analytics.log
DASHBOARD_SCRIPT=/usr/local/bin/analytics-dashboard-data.mjs
CONTENT_MAP=/usr/local/share/analytics-content-map.json

case "$MODE" in
  --recent|--all) ;;
  *)
    echo "Usage: $0 [--recent|--all]" >&2
    exit 64
    ;;
esac

# 合并 fitness 独立访问日志(含 logrotate 轮转的历史;zcat 失败则 cat 明文;sort -u 去重防重复统计)
TMP=$(mktemp)
{
  cat /var/log/nginx/fitness.access.log 2>/dev/null
  for f in /var/log/nginx/fitness.access.log.1 /var/log/nginx/fitness.access.log.[0-9]*.gz; do
    [ -f "$f" ] && { zcat "$f" 2>/dev/null || cat "$f"; }
  done
} | sort -u > "$TMP"

# GoAccess COMBINED 完整参数
GA_ARGS=(
  --no-global-config
  --time-format='%H:%M:%S'
  --date-format='%d/%b/%Y'
  --log-format=COMBINED
)

gen() { # $1=过滤后的日志文件  $2=输出前缀(不带 .json)
  goaccess "${GA_ARGS[@]}" -o "$DIR/$2.json" "$1"
  chmod 644 "$DIR/$2.json"
}

# 分档:24h / 7d / 30d(awk 按 [dd/Mon/yyyy:HH:MM:SS 时间戳过滤)
NOW=$(date +%s)
for spec in "24h:86400" "7d:604800" "30d:2592000"; do
  name="${spec%%:*}"; span="${spec##*:}"
  START=$(( NOW - span ))
  FILTERED="$TMP.$name"
  awk -v start="$START" -v now="$NOW" '
    function monthnum(m, s) {
      s = "JanFebMarAprMayJunJulAugSepOctNovDec"
      i = index(s, m)
      return i ? int((i + 2) / 3) : 0
    }
    match($0, /\[[0-9]{2}\/[A-Za-z]{3}\/[0-9]{4}:[0-9]{2}:[0-9]{2}:[0-9]{2}/) {
      ts = substr($0, RSTART + 1, RLENGTH - 1)   # dd/Mon/yyyy:HH:MM:SS
      split(ts, p, /[/:]/)
      epoch = mktime(p[3] " " monthnum(p[2]) " " p[1] " " p[4] " " p[5] " " p[6])
      if (epoch >= start && epoch <= now) print
    }
  ' "$TMP" > "$FILTERED"
  gen "$FILTERED" "fitness.$name"
  node "$DASHBOARD_SCRIPT" \
    --reports-dir "$DIR" \
    --events-log "$EVENTS_LOG" \
    --content-map "$CONTENT_MAP" \
    --site fitness \
    --range "$name"
  rm -f "$FILTERED"
done

if [ "$MODE" = "--all" ]; then
  gen "$TMP" fitness
  node "$DASHBOARD_SCRIPT" \
    --reports-dir "$DIR" \
    --events-log "$EVENTS_LOG" \
    --content-map "$CONTENT_MAP" \
    --site fitness \
    --range all

  # 摘要(给首页显示,累计口径)
  SUMMARY="$DIR/summary.json"
  TOTAL=$(jq '.general.total_requests // 0' "$DIR/fitness.json" 2>/dev/null || echo 0)
  UNIQUE=$(jq '.general.unique_visitors // 0' "$DIR/fitness.json" 2>/dev/null || echo 0)
  BW=$(jq '.general.bandwidth // 0' "$DIR/fitness.json" 2>/dev/null || echo 0)
  cat > "$SUMMARY" <<EOF
{"total":$TOTAL,"unique":$UNIQUE,"bytes":$BW,"updated":"$(date -Iseconds)"}
EOF
  chmod 644 "$SUMMARY"
fi

rm -f "$TMP"
