export interface ChartSeries {
  label: string;
  value: number;
}

const WIDTH = 480;
const BAR_HEIGHT = 28;
const GAP = 10;
const LABEL_WIDTH = 120;
const MARGIN_TOP = 36;

export function barChartSvg(title: string, series: ChartSeries[]): string {
  const maxValue = Math.max(...series.map((s) => s.value), 1);
  const height = MARGIN_TOP + series.length * (BAR_HEIGHT + GAP);
  const barAreaWidth = WIDTH - LABEL_WIDTH - 60;

  const bars = series
    .map((s, i) => {
      const y = MARGIN_TOP + i * (BAR_HEIGHT + GAP);
      const barWidth = Math.max((s.value / maxValue) * barAreaWidth, 1);
      return `
        <text x="0" y="${y + BAR_HEIGHT / 2 + 4}" font-size="12" fill="currentColor">${escapeXml(s.label)}</text>
        <rect x="${LABEL_WIDTH}" y="${y}" width="${barWidth}" height="${BAR_HEIGHT}" fill="#4c78a8" />
        <text x="${LABEL_WIDTH + barWidth + 6}" y="${y + BAR_HEIGHT / 2 + 4}" font-size="12" fill="currentColor">${s.value.toFixed(1)}</text>
      `;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}">
    <text x="0" y="20" font-size="14" font-weight="bold" fill="currentColor">${escapeXml(title)}</text>
    ${bars}
  </svg>`;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]!));
}
