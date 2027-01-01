// Each desktop chart already owns its value formatter, cursor, tooltip and
// nearest-point selection. Feed them the same time coordinate across panels.
export function linkPlots(port, root) {
  const plots = [...root.querySelectorAll('.monitor-chart__plot')];
  function measure() {
    const boxes = plots.map((plot) => {
      const { left, top, width, height } = plot.getBoundingClientRect();
      return [left / innerWidth, top / innerHeight, width / innerWidth, height / innerHeight];
    });
    port.postMessage({ type: 'plots', boxes });
  }
  const resize = new ResizeObserver(measure);
  plots.forEach((plot) => resize.observe(plot));
  measure();
  let last;
  function inspect(position) {
    if (last === position) return;
    last = position;
    const positions = plots.map((plot) => {
      const rect = plot.getBoundingClientRect();
      return rect.left + (position ?? 0.66) * rect.width;
    });
    plots.forEach((plot, i) => {
      plot.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: positions[i] }));
    });
  }
  return { inspect, dispose: () => resize.disconnect() };
}
