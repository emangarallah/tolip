import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, FileText, RefreshCw, TrendingUp } from 'lucide-react';

type ReportPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';

interface PeriodRow {
  periodKey: string;
  orderCount: number;
  units: number;
  itemsNorth: number;
  deliveryNorth: number;
  revenueNorth: number;
}

interface ReportPayload {
  period: ReportPeriod;
  year: number;
  month: number;
  totals: {
    orderCount: number;
    units: number;
    itemsNorth: number;
    deliveryNorth: number;
    revenueNorth: number;
    salesByCurrency: {
      yerNorth: number;
      yerSouth: number;
      sar: number;
    };
    salesByCurrencyNorth: {
      yerNorth: number;
      yerSouth: number;
      sar: number;
    };
  };
  periods: PeriodRow[];
  topProducts: Array<{ id: string; name: string; units: number; revenueNorth: number }>;
  availableYears: number[];
  comparison: {
    year: number;
    previousYear: number;
    revenueNorth: number;
    previousRevenueNorth: number;
    changePercent: number | null;
  };
}

const numberFormat = new Intl.NumberFormat('ar-YE', { maximumFractionDigits: 0 });
const money = (value: number) => numberFormat.format(Number(value) || 0);
const salesPieColors = ['#C74169', '#7D9180', '#D9A441', '#6E85A6', '#A78BBA', '#D98159', '#5F9C9B'];

const pieSlicePath = (startRatio: number, endRatio: number) => {
  const center = 110;
  const radius = 96;
  const startAngle = startRatio * Math.PI * 2 - Math.PI / 2;
  const endAngle = endRatio * Math.PI * 2 - Math.PI / 2;
  if (endRatio - startRatio >= 0.999999) {
    return `M ${center} ${center - radius} A ${radius} ${radius} 0 1 1 ${center} ${center + radius} A ${radius} ${radius} 0 1 1 ${center} ${center - radius} Z`;
  }
  const startX = center + radius * Math.cos(startAngle);
  const startY = center + radius * Math.sin(startAngle);
  const endX = center + radius * Math.cos(endAngle);
  const endY = center + radius * Math.sin(endAngle);
  const largeArc = endAngle - startAngle > Math.PI ? 1 : 0;
  return `M ${center} ${center} L ${startX} ${startY} A ${radius} ${radius} 0 ${largeArc} 1 ${endX} ${endY} Z`;
};

const monthNames = Array.from({ length: 12 }, (_item, index) =>
  new Intl.DateTimeFormat('ar-YE', { month: 'long', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2026, index, 1)))
);

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const csvCell = (value: unknown) => '"' + String(value ?? '').replace(/"/g, '""') + '"';

const reportTitle = (period: ReportPeriod, year: number, month: number) => {
  if (period === 'daily') return 'تقرير يومي - ' + monthNames[month - 1] + ' ' + year;
  if (period === 'weekly') return 'تقرير أسبوعي - ' + year;
  if (period === 'monthly') return 'تقرير شهري - ' + year;
  return 'التقرير السنوي التاريخي لمتجر توليب';
};

export const AdminReports: React.FC<{ token: string }> = ({ token }) => {
  const currentDate = new Date();
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [year, setYear] = useState(currentDate.getFullYear());
  const [month, setMonth] = useState(currentDate.getMonth() + 1);
  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        period,
        year: String(year),
        month: String(month),
      });
      const response = await fetch('/api/admin/reports?' + params.toString(), {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
      });
      if (response.status === 401) {
        throw new Error('انتهت جلسة الإدارة. سجّلي الدخول مرة أخرى.');
      }
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.error || 'تعذر تحميل تقرير المبيعات.');
      }
      setReport(await response.json());
    } catch (loadError: any) {
      setError(loadError?.message || 'حدث خطأ أثناء تحميل التقرير.');
    } finally {
      setLoading(false);
    }
  }, [token, period, year, month]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const chartRows = useMemo(() => {
    if (!report) return [];
    return report.periods.map((row) => {
      let label = row.periodKey;
      if (period === 'daily') label = row.periodKey.slice(8, 10);
      else if (period === 'monthly') {
        const monthIndex = Number(row.periodKey.slice(5, 7)) - 1;
        label = monthNames[monthIndex] || row.periodKey;
      } else if (period === 'yearly') label = row.periodKey.slice(0, 4);
      else {
        const date = new Date(row.periodKey + 'T00:00:00Z');
        label = new Intl.DateTimeFormat('ar-YE', {
          day: 'numeric',
          month: 'short',
          timeZone: 'UTC',
        }).format(date);
      }
      return { ...row, label };
    });
  }, [report, period]);

  const chartPoints = useMemo(() => {
    const values = chartRows.map((row) => row.revenueNorth);
    const maxValue = Math.max(1, ...values);
    return chartRows.map((row, index) => ({
      ...row,
      x: chartRows.length <= 1 ? 360 : 34 + (index * 692) / (chartRows.length - 1),
      y: 176 - (row.revenueNorth / maxValue) * 142,
    }));
  }, [chartRows]);

  const chartPointString = chartPoints.map((point) => point.x + ',' + point.y).join(' ');
  const salesPieSlices = useMemo(() => {
    const rows = chartRows
      .map((row) => ({ label: row.label, amount: Math.max(0, Number(row.revenueNorth) || 0) }))
      .filter((row) => row.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    if (!rows.length) return [];

    const visibleRows = rows.length > 7
      ? [
          ...rows.slice(0, 6),
          { label: 'بقية الفترات', amount: rows.slice(6).reduce((sum, row) => sum + row.amount, 0) },
        ]
      : rows;
    const total = visibleRows.reduce((sum, row) => sum + row.amount, 0);
    let nextStart = 0;

    return visibleRows.map((row, index) => {
      const share = row.amount / total;
      const slice = {
        ...row,
        color: salesPieColors[index % salesPieColors.length],
        percentage: share * 100,
        start: nextStart,
        end: nextStart + share,
      };
      nextStart += share;
      return slice;
    });
  }, [chartRows]);

  const labelInterval = Math.max(1, Math.ceil(chartPoints.length / 8));
  const title = reportTitle(period, year, month);
  const bestPeriod = chartRows.length
    ? chartRows.reduce((best, row) => row.revenueNorth > best.revenueNorth ? row : best, chartRows[0])
    : null;
  const currencyBars = [
    { label: 'الريال الشمالي القديم', amount: report?.totals.salesByCurrencyNorth.yerNorth || 0 },
    { label: 'الريال الجنوبي الجديد بعد التحويل', amount: report?.totals.salesByCurrencyNorth.yerSouth || 0 },
    { label: 'الريال السعودي بعد التحويل', amount: report?.totals.salesByCurrencyNorth.sar || 0 },
  ];
  const currencyMaximum = Math.max(1, ...currencyBars.map((item) => item.amount));
  const productMaximum = Math.max(1, ...(report?.topProducts || []).map((item) => item.revenueNorth));
  const comparisonMaximum = Math.max(
    1,
    report?.comparison.revenueNorth || 0,
    report?.comparison.previousRevenueNorth || 0
  );

  const getExportRows = () => {
    if (!report) return [];
    return [
      ['الفترة', 'عدد الطلبات', 'عدد الوحدات', 'قيمة المنتجات بالشمالي القديم', 'رسوم التوصيل بالشمالي القديم', 'إجمالي المبيعات بالشمالي القديم'],
      ...report.periods.map((row) => [
        row.periodKey,
        row.orderCount,
        row.units,
        row.itemsNorth,
        row.deliveryNorth,
        row.revenueNorth,
      ]),
    ];
  };

  const getExportMarkup = () => {
    if (!report) return '';
    const summaryRows = [
      ['عدد الطلبات المعتمدة', report.totals.orderCount],
      ['عدد الوحدات المباعة', report.totals.units],
      ['قيمة المنتجات بالريال الشمالي القديم', report.totals.itemsNorth],
      ['رسوم التوصيل بالريال الشمالي القديم', report.totals.deliveryNorth],
      ['إجمالي المبيعات بالريال الشمالي القديم', report.totals.revenueNorth],
      ['المبيعات بالريال الشمالي القديم', report.totals.salesByCurrency.yerNorth],
      ['المبيعات بالريال الجنوبي الجديد', report.totals.salesByCurrency.yerSouth],
      ['المبيعات بالريال السعودي', report.totals.salesByCurrency.sar],
      ['مبيعات الشمالي القديم بعد التحويل من كل العملات', report.totals.itemsNorth],
      ['مبيعات الشمالي بعد التحويل من العملات الأجنبية', report.totals.salesByCurrencyNorth.yerSouth + report.totals.salesByCurrencyNorth.sar],
    ];
    const chartLabels = chartPoints.map((point, index) => (
      index % labelInterval === 0
        ? '<text x="' + point.x + '" y="202" font-size="11" text-anchor="middle" fill="#717772">' + escapeHtml(point.label) + '</text>'
        : ''
    )).join('');
    const chartCircles = chartPoints.map((point) =>
      '<circle cx="' + point.x + '" cy="' + point.y + '" r="3.5" fill="#C74169" />'
    ).join('');
    const salesChart = chartPoints.length
      ? '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 220" width="760" height="220"><line x1="26" y1="176" x2="734" y2="176" stroke="#D9D2C9"/><line x1="26" y1="105" x2="734" y2="105" stroke="#EEE9E4" stroke-dasharray="4 5"/><line x1="26" y1="34" x2="734" y2="34" stroke="#EEE9E4" stroke-dasharray="4 5"/><polyline points="' + escapeHtml(chartPointString) + '" fill="none" stroke="#C74169" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' + chartCircles + chartLabels + '</svg>'
      : '<p>لا توجد بيانات للرسم البياني في هذه الفترة.</p>';
    const currencyChart = currencyBars.map((item) => {
      const width = Math.max(0, Math.min(100, (item.amount / currencyMaximum) * 100));
      return '<div style="margin:8px 0"><p>' + escapeHtml(item.label) + ' — ' + money(item.amount) + ' ريال شمالي قديم</p><div style="height:10px;background:#eee;border-radius:8px;overflow:hidden"><div style="height:10px;width:' + width + '%;background:#7D9180;border-radius:8px"></div></div></div>';
    }).join('');
    const comparisonChart = [
      { label: String(report.comparison.year), amount: report.comparison.revenueNorth },
      { label: String(report.comparison.previousYear), amount: report.comparison.previousRevenueNorth },
    ].map((item) => {
      const width = Math.max(0, Math.min(100, (item.amount / comparisonMaximum) * 100));
      return '<div style="margin:8px 0"><p>' + escapeHtml(item.label) + ' — ' + money(item.amount) + '</p><div style="height:10px;background:#eee;border-radius:8px;overflow:hidden"><div style="height:10px;width:' + width + '%;background:#C74169;border-radius:8px"></div></div></div>';
    }).join('');
    const productChart = report.topProducts.slice(0, 5).map((product, index) => {
      const width = Math.max(0, Math.min(100, (product.revenueNorth / productMaximum) * 100));
      return '<div style="margin:8px 0"><p>' + escapeHtml((index + 1) + '. ' + product.name) + ' — ' + money(product.revenueNorth) + ' ريال شمالي قديم</p><div style="height:10px;background:#eee;border-radius:8px;overflow:hidden"><div style="height:10px;width:' + width + '%;background:#C74169;border-radius:8px"></div></div></div>';
    }).join('');
    const periodRows = report.periods.map((row) =>
      '<tr><td>' + escapeHtml(row.periodKey) + '</td><td>' + money(row.orderCount) +
      '</td><td>' + money(row.units) + '</td><td>' + money(row.itemsNorth) +
      '</td><td>' + money(row.deliveryNorth) + '</td><td>' + money(row.revenueNorth) + '</td></tr>'
    ).join('');
    const productRows = report.topProducts.map((product) =>
      '<tr><td>' + escapeHtml(product.name) + '</td><td>' + money(product.units) +
      '</td><td>' + money(product.revenueNorth) + '</td></tr>'
    ).join('');
    const summaryHtml = summaryRows.map((row) =>
      '<tr><th>' + escapeHtml(row[0]) + '</th><td>' + escapeHtml(row[1]) + '</td></tr>'
    ).join('');
    return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' +
      escapeHtml(title) + '</title><style>' +
      'body{font-family:Arial,sans-serif;color:#202720;padding:24px}h1{color:#a92f53}h2{margin-top:28px}' +
      'table{width:100%;border-collapse:collapse;margin:12px 0 24px}th,td{border:1px solid #ddd;padding:8px;text-align:right}' +
      'th{background:#f7f1ed}p{color:#666}@page{size:A4 landscape;margin:12mm}' +
      '</style></head><body><h1>توليب | ' + escapeHtml(title) + '</h1>' +
      '<p>تُحتسب المبيعات من الطلبات المعتمدة وقيد التجهيز والخارجة للتوصيل والمسلّمة.</p>' +
      '<h2>ملخص المبيعات</h2><table>' + summaryHtml + '</table>' +
      '<h2>مخطط حركة المبيعات</h2>' + salesChart +
      '<h2>أفضل المنتجات بيانيًا</h2>' + productChart +
      '<h2>المبيعات حسب العملة بعد التحويل إلى الشمالي القديم</h2>' + currencyChart +
      '<h2>المقارنة السنوية</h2>' + comparisonChart +
      '<h2>تفاصيل الفترات</h2><table><tr><th>الفترة</th><th>الطلبات</th><th>الوحدات</th><th>قيمة المنتجات (شمالي قديم)</th><th>التوصيل</th><th>الإجمالي (شمالي قديم)</th></tr>' +
      periodRows + '</table><h2>أفضل المنتجات</h2><table><tr><th>المنتج</th><th>الوحدات</th><th>قيمة المبيعات بالشمالي القديم</th></tr>' +
      productRows + '</table></body></html>';
  };

  const downloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const exportCsv = () => {
    if (!report) return;
    const currencyRows = [
      [],
      ['ملخص العملات', 'المبلغ'],
      ['الريال الشمالي القديم', report.totals.salesByCurrency.yerNorth],
      ['الريال الجنوبي الجديد', report.totals.salesByCurrency.yerSouth],
      ['الريال السعودي', report.totals.salesByCurrency.sar],
      ['قيمة المبيعات بالشمالي القديم بعد التحويل', report.totals.itemsNorth],
      ['رسوم التوصيل بالشمالي القديم', report.totals.deliveryNorth],
      [],
      ['أفضل المنتجات', 'الوحدات', 'قيمة المبيعات بالشمالي القديم'],
      ...report.topProducts.map((product) => [product.name, product.units, product.revenueNorth]),
    ];
    const csv = [...getExportRows(), ...currencyRows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    downloadBlob(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }), 'tolip-sales-report-' + period + '-' + year + '.csv');
  };

  // Excel-compatible HTML workbook. It opens directly in Microsoft Excel.
  const exportExcel = () => {
    if (!report) return;
    const markup = getExportMarkup();
    downloadBlob(new Blob(['\uFEFF', markup], { type: 'application/vnd.ms-excel;charset=utf-8' }), 'tolip-sales-report-' + period + '-' + year + '.xls');
  };

  const exportPdf = () => {
    if (!report) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setError('يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم إعادة المحاولة.');
      return;
    }
    printWindow.document.open();
    printWindow.document.write(getExportMarkup());
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const comparisonText = report?.comparison.changePercent === null || report?.comparison.changePercent === undefined
    ? 'لا توجد بيانات كافية للمقارنة'
    : (report.comparison.changePercent >= 0 ? '+' : '') + report.comparison.changePercent.toFixed(1) + '%';

  const availableYears = Array.from(new Set([
    year,
    currentDate.getFullYear(),
    ...(report?.availableYears || []),
  ])).sort((a, b) => b - a);

  return (
    <section className="space-y-5" dir="rtl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-black text-[#1F2421] dark:text-white">تقارير المبيعات والإحصائيات</h2>
          <p className="mt-1 text-xs text-[#717772] dark:text-[#A8B0AA]">تقارير داخلية للإدارة مع اختيار الفترات والسنوات السابقة.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadReport()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D9D2C9] bg-white px-4 py-2.5 text-xs font-bold text-[#1F2421] hover:bg-[#FAF8F5] disabled:opacity-60 dark:border-[#343B36] dark:bg-[#1E2320] dark:text-white"
        >
          <RefreshCw className={'h-4 w-4 ' + (loading ? 'animate-spin' : '')} />
          تحديث التقرير
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EBE4DC] bg-[#F7F5F0] p-3 dark:border-[#2D332F] dark:bg-[#1B211D] sm:grid-cols-3">
        <label className="space-y-1 text-xs font-bold text-[#555C57] dark:text-[#CFD4D0]">
          نوع التقرير
          <select value={period} onChange={(event) => setPeriod(event.target.value as ReportPeriod)} className="w-full rounded-xl border border-[#D9D2C9] bg-white px-3 py-2.5 text-xs text-[#1F2421] dark:border-[#343B36] dark:bg-[#161917] dark:text-white">
            <option value="daily">يومي - تفاصيل أيام الشهر</option>
            <option value="weekly">أسبوعي - تفاصيل أسابيع السنة</option>
            <option value="monthly">شهري - تفاصيل أشهر السنة</option>
            <option value="yearly">سنوي - جميع السنوات</option>
          </select>
        </label>
        {period !== 'yearly' && (
          <label className="space-y-1 text-xs font-bold text-[#555C57] dark:text-[#CFD4D0]">
            السنة
            <select value={year} onChange={(event) => setYear(Number(event.target.value))} className="w-full rounded-xl border border-[#D9D2C9] bg-white px-3 py-2.5 text-xs text-[#1F2421] dark:border-[#343B36] dark:bg-[#161917] dark:text-white">
              {availableYears.map((yearOption) => (
                <option key={yearOption} value={yearOption}>{yearOption}</option>
              ))}
            </select>
          </label>
        )}
        {period === 'daily' && (
          <label className="space-y-1 text-xs font-bold text-[#555C57] dark:text-[#CFD4D0]">
            الشهر
            <select value={month} onChange={(event) => setMonth(Number(event.target.value))} className="w-full rounded-xl border border-[#D9D2C9] bg-white px-3 py-2.5 text-xs text-[#1F2421] dark:border-[#343B36] dark:bg-[#161917] dark:text-white">
              {monthNames.map((monthName, index) => (
                <option key={monthName} value={index + 1}>{monthName}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
      {loading && !report && <div className="rounded-2xl border border-[#EBE4DC] bg-white p-8 text-center text-sm text-[#717772] dark:border-[#2D332F] dark:bg-[#1E2320]">جاري تحميل تقرير المبيعات...</div>}

      {report && (
        <>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <p className="text-xs text-[#717772] dark:text-[#A8B0AA]">إجمالي المبيعات بالشمالي القديم</p>
              <p className="mt-2 text-xl font-black tabular-nums text-[#2D5237] dark:text-[#8CC49A]">{money(report.totals.revenueNorth)}</p>
              <p className="mt-1 text-[10px] text-[#8C938E]">يشمل رسوم التوصيل</p>
            </div>
            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <p className="text-xs text-[#717772] dark:text-[#A8B0AA]">الطلبات المعتمدة</p>
              <p className="mt-2 text-xl font-black tabular-nums text-[#1F2421] dark:text-white">{money(report.totals.orderCount)}</p>
            </div>
            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <p className="text-xs text-[#717772] dark:text-[#A8B0AA]">الوحدات المباعة</p>
              <p className="mt-2 text-xl font-black tabular-nums text-[#1F2421] dark:text-white">{money(report.totals.units)}</p>
            </div>
            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <p className="text-xs text-[#717772] dark:text-[#A8B0AA]">رسوم التوصيل بالشمالي القديم</p>
              <p className="mt-2 text-xl font-black tabular-nums text-[#1F2421] dark:text-white">{money(report.totals.deliveryNorth)}</p>
            </div>
            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <p className="text-xs text-[#717772] dark:text-[#A8B0AA]">أعلى فترة مبيعًا</p>
              <p className="mt-2 text-lg font-black text-[#1F2421] dark:text-white">{bestPeriod?.label || '—'}</p>
              <p className="mt-1 text-[10px] text-[#8C938E]">{money(bestPeriod?.revenueNorth || 0)} ريال شمالي قديم</p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#1F2421] dark:text-white">حركة المبيعات</h3>
                <p className="mt-1 text-[11px] text-[#717772] dark:text-[#A8B0AA]">{title}</p>
              </div>
              <TrendingUp className="h-5 w-5 text-[#C74169]" />
            </div>
            {chartPoints.length ? (
              <div className="w-full overflow-x-auto">
                <svg viewBox="0 0 760 220" role="img" aria-label="الرسم البياني لحركة المبيعات" className="h-auto min-w-[560px] w-full">
                  <line x1="26" y1="176" x2="734" y2="176" stroke="#D9D2C9" strokeWidth="1" />
                  <line x1="26" y1="105" x2="734" y2="105" stroke="#EEE9E4" strokeWidth="1" strokeDasharray="4 5" />
                  <line x1="26" y1="34" x2="734" y2="34" stroke="#EEE9E4" strokeWidth="1" strokeDasharray="4 5" />
                  <polyline points={chartPointString} fill="none" stroke="#C74169" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                  {chartPoints.map((point, index) => (
                    <g key={point.periodKey}>
                      <circle cx={point.x} cy={point.y} r="3.5" fill="#C74169" />
                      {index % labelInterval === 0 && <text x={point.x} y="202" fontSize="11" textAnchor="middle" fill="#717772">{point.label}</text>}
                    </g>
                  ))}
                </svg>
              </div>
            ) : (
              <p className="rounded-xl bg-[#FAF8F5] p-8 text-center text-xs text-[#717772] dark:bg-[#161917] dark:text-[#A8B0AA]">لا توجد مبيعات معتمدة في هذه الفترة.</p>
            )}
          </div>

          <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
            <div className="mb-4">
              <h3 className="text-sm font-extrabold text-[#1F2421] dark:text-white">التوزيع الدائري للمبيعات حسب الفترة</h3>
              <p className="mt-1 text-[11px] text-[#717772] dark:text-[#A8B0AA]">نسبة مساهمة كل يوم أو أسبوع أو شهر أو سنة من إجمالي مبيعات التقرير المحدد.</p>
            </div>
            {salesPieSlices.length ? (
              <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-[minmax(180px,0.9fr)_1.1fr]">
                <div className="flex justify-center">
                  <svg viewBox="0 0 220 220" role="img" aria-label="رسم دائري يوضح توزيع المبيعات حسب الفترة" className="h-auto w-full max-w-[240px]">
                    {salesPieSlices.map((slice) => (
                      <path
                        key={slice.label}
                        d={pieSlicePath(slice.start, slice.end)}
                        fill={slice.color}
                        stroke="white"
                        strokeWidth="1.5"
                      >
                        <title>{slice.label}: {money(slice.amount)} ريال شمالي قديم ({slice.percentage.toFixed(1)}%)</title>
                      </path>
                    ))}
                  </svg>
                </div>
                <div className="space-y-2">
                  {salesPieSlices.map((slice) => (
                    <div key={slice.label} className="flex items-center justify-between gap-3 rounded-xl bg-[#FAF8F5] p-2.5 text-xs dark:bg-[#161917]">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: slice.color }} />
                        <span className="truncate text-[#555C57] dark:text-[#CFD4D0]">{slice.label}</span>
                      </div>
                      <div className="shrink-0 text-left">
                        <strong className="block tabular-nums text-[#1F2421] dark:text-white">{slice.percentage.toFixed(1)}%</strong>
                        <span className="text-[10px] tabular-nums text-[#717772] dark:text-[#A8B0AA]">{money(slice.amount)}</span>
                      </div>
                    </div>
                  ))}
                  <p className="border-t border-[#EFE9E2] pt-2 text-[11px] font-bold text-[#1F2421] dark:border-[#2D332F] dark:text-white">
                    إجمالي المبيعات: {money(salesPieSlices.reduce((sum, slice) => sum + slice.amount, 0))} ريال شمالي قديم
                  </p>
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-[#FAF8F5] p-8 text-center text-xs text-[#717772] dark:bg-[#161917] dark:text-[#A8B0AA]">لا توجد مبيعات معتمدة لعرضها في الرسم الدائري.</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <h3 className="mb-3 text-sm font-extrabold text-[#1F2421] dark:text-white">تفصيل المبيعات حسب العملة</h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between gap-3 rounded-xl bg-[#FAF8F5] p-3 dark:bg-[#161917]"><span>المبيعات بعملة الطلب - الشمالي القديم</span><strong>{money(report.totals.salesByCurrency.yerNorth)}</strong></div>
                <div className="flex justify-between gap-3 rounded-xl bg-[#FAF8F5] p-3 dark:bg-[#161917]"><span>المبيعات بعملة الطلب - الجنوبي الجديد</span><strong>{money(report.totals.salesByCurrency.yerSouth)}</strong></div>
                <div className="flex justify-between gap-3 rounded-xl bg-[#FAF8F5] p-3 dark:bg-[#161917]"><span>المبيعات بعملة الطلب - السعودي</span><strong>{money(report.totals.salesByCurrency.sar)}</strong></div>
                <div className="border-t border-[#EFE9E2] pt-3 dark:border-[#2D332F]">
                  <p className="mb-3 font-bold">مقارنة العملات بعد تحويلها إلى الشمالي القديم</p>
                  {currencyBars.map((item) => (
                    <div key={item.label} className="mb-3">
                      <div className="mb-1 flex justify-between gap-2"><span>{item.label}</span><strong>{money(item.amount)}</strong></div>
                      <div className="h-2.5 overflow-hidden rounded-full bg-[#EEE9E4] dark:bg-[#303832]">
                        <div className="h-full rounded-full bg-[#C74169]" style={{ width: (item.amount / currencyMaximum * 100) + '%' }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between gap-3"><span>رسوم التوصيل (شمالي قديم)</span><strong>{money(report.totals.deliveryNorth)}</strong></div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
              <h3 className="mb-3 flex items-center gap-2 text-sm font-extrabold text-[#1F2421] dark:text-white"><BarChart3 className="h-4 w-4 text-[#C74169]" /> مقارنة سنوية</h3>
              <p className="text-xs text-[#717772] dark:text-[#A8B0AA]">مبيعات عام {report.comparison.year} مقارنة بعام {report.comparison.previousYear}</p>
              <p className="mt-2 text-2xl font-black tabular-nums text-[#1F2421] dark:text-white">{comparisonText}</p>
              <p className="mt-1 text-[11px] text-[#717772] dark:text-[#A8B0AA]">{money(report.comparison.revenueNorth)} مقابل {money(report.comparison.previousRevenueNorth)} ريال شمالي قديم</p>
              <div className="mt-4 space-y-3">
                <div>
                  <div className="mb-1 flex justify-between text-[11px]"><span>{report.comparison.year}</span><strong>{money(report.comparison.revenueNorth)}</strong></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#EEE9E4] dark:bg-[#303832]"><div className="h-full rounded-full bg-[#C74169]" style={{ width: (report.comparison.revenueNorth / comparisonMaximum * 100) + '%' }} /></div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-[11px]"><span>{report.comparison.previousYear}</span><strong>{money(report.comparison.previousRevenueNorth)}</strong></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#EEE9E4] dark:bg-[#303832]"><div className="h-full rounded-full bg-[#7D9180]" style={{ width: (report.comparison.previousRevenueNorth / comparisonMaximum * 100) + '%' }} /></div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#EFE9E2] bg-white p-4 dark:border-[#2D332F] dark:bg-[#1E2320]">
            <h3 className="mb-3 text-sm font-extrabold text-[#1F2421] dark:text-white">أفضل المنتجات في الفترة المحددة</h3>
            {report.topProducts.length ? (
              <>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[440px] text-right text-xs">
                  <thead><tr className="border-b border-[#EFE9E2] text-[#717772] dark:border-[#2D332F]"><th className="p-2">المنتج</th><th className="p-2">عدد الوحدات</th><th className="p-2">قيمة المبيعات بالشمالي القديم</th></tr></thead>
                  <tbody>
                    {report.topProducts.map((product, index) => (
                      <tr key={product.id} className="border-b border-[#F3EFEA] last:border-0 dark:border-[#252C27]">
                        <td className="p-2 font-bold">{index + 1}. {product.name}</td>
                        <td className="p-2 tabular-nums">{money(product.units)}</td>
                        <td className="p-2 tabular-nums">{money(product.revenueNorth)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-5 space-y-3">
                <h4 className="text-xs font-bold text-[#555C57] dark:text-[#CFD4D0]">مخطط أفضل المنتجات</h4>
                {report.topProducts.slice(0, 5).map((product) => (
                  <div key={product.id}>
                    <div className="mb-1 flex justify-between gap-2 text-[11px]">
                      <span className="truncate">{product.name}</span>
                      <strong className="shrink-0">{money(product.revenueNorth)}</strong>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#EEE9E4] dark:bg-[#303832]">
                      <div className="h-full rounded-full bg-[#C74169]" style={{ width: (product.revenueNorth / productMaximum * 100) + '%' }} />
                    </div>
                  </div>
                ))}
              </div>
              </>
            ) : (
              <p className="text-xs text-[#717772]">لا توجد منتجات مباعة في الفترة المحددة.</p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportExcel} className="inline-flex items-center gap-2 rounded-xl bg-[#1F2421] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#343B36] dark:bg-[#D45278] dark:hover:bg-[#B83D62]"><FileSpreadsheet className="h-4 w-4" /> تنزيل Excel</button>
            <button type="button" onClick={exportCsv} className="inline-flex items-center gap-2 rounded-xl border border-[#D9D2C9] bg-white px-4 py-2.5 text-xs font-bold text-[#1F2421] hover:bg-[#FAF8F5] dark:border-[#343B36] dark:bg-[#1E2320] dark:text-white"><Download className="h-4 w-4" /> تنزيل CSV</button>
            <button type="button" onClick={exportPdf} className="inline-flex items-center gap-2 rounded-xl border border-[#D9D2C9] bg-white px-4 py-2.5 text-xs font-bold text-[#1F2421] hover:bg-[#FAF8F5] dark:border-[#343B36] dark:bg-[#1E2320] dark:text-white"><FileText className="h-4 w-4" /> طباعة / حفظ PDF</button>
          </div>
          <p className="text-[10px] leading-5 text-[#8C938E] dark:text-[#8D9690]">تُحتسب الطلبات المؤكدة وقيد التجهيز والخارجة للتوصيل والمسلّمة فقط. الطلبات الجديدة والملغاة لا تدخل في إجمالي المبيعات. الطلبات القديمة التي لم يكن لها تاريخ تأكيد مستقل تُعرض باستخدام تاريخ إنشائها.</p>
        </>
      )}
    </section>
  );
};
