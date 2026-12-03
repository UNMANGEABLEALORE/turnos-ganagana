import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js';

// Estilo base de todos los gráficos (letra Inter, animación de entrada)
Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
Chart.defaults.color = '#2A5747';
Chart.defaults.plugins.legend.labels.usePointStyle = true;
// Solo se cambian las propiedades: reemplazar el objeto entero rompe el motor de animación de Chart.js
if (Chart.defaults.animation) {
  const sinAnimaciones = document.documentElement.classList.contains('sin-animaciones');
  Chart.defaults.animation.duration = sinAnimaciones ? 0 : 700;   // modo sin animaciones: los gráficos salen de una
  Chart.defaults.animation.easing = 'easeOutQuart';
}

/**
 * Gráfico de Chart.js. Se crea una vez y se actualiza (con animación) cuando cambian los datos.
 * `config` debe ser estable entre renders si los datos no cambian (usar useMemo).
 */
export default function Grafico({ config, alto = 300, etiqueta }: {
  config: ChartConfiguration; alto?: number; etiqueta: string;
}) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const grafico = useRef<Chart | null>(null);

  useEffect(() => {
    if (!lienzo.current) return;
    if (grafico.current && (grafico.current.config as { type?: string }).type === config.type) {
      // Mismo tipo: se cambian los datos y Chart.js anima la transición
      grafico.current.data = config.data;
      if (config.options) grafico.current.options = config.options;
      grafico.current.update();
    } else {
      grafico.current?.destroy();
      grafico.current = new Chart(lienzo.current, config);
    }
  }, [config]);

  useEffect(() => () => { grafico.current?.destroy(); grafico.current = null; }, []);

  return (
    <div className="rp-lienzo" style={{ height: alto }}>
      <canvas ref={lienzo} role="img" aria-label={etiqueta} />
    </div>
  );
}
