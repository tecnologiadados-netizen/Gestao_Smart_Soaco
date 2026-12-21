import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function MenuNotificacaoDot({
  visivel,
  sidebarOpen,
  compacto = false,
  resumo,
}: {
  visivel: boolean;
  sidebarOpen: boolean;
  compacto?: boolean;
  resumo: string;
}) {
  const tooltipId = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const [aberto, setAberto] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!aberto) return;
    const atualizar = () => {
      const el = ref.current;
      if (!el) return;
      const box = el.getBoundingClientRect();
      setPos({
        top: Math.max(8, box.top + box.height / 2),
        left: box.right + 10,
      });
    };
    atualizar();
    window.addEventListener('scroll', atualizar, true);
    window.addEventListener('resize', atualizar);
    return () => {
      window.removeEventListener('scroll', atualizar, true);
      window.removeEventListener('resize', atualizar);
    };
  }, [aberto]);

  if (!visivel) return null;

  const linhas = resumo.split('\n').filter(Boolean);

  return (
    <>
      <span
        ref={ref}
        className={`menu-notif-dot ${compacto || !sidebarOpen ? 'menu-notif-dot--compacto' : 'ml-auto'}`}
        tabIndex={0}
        aria-label={resumo}
        aria-describedby={aberto ? tooltipId : undefined}
        onMouseEnter={() => setAberto(true)}
        onMouseLeave={() => setAberto(false)}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="menu-notif-dot__ping" aria-hidden />
        <span className="menu-notif-dot__core" aria-hidden />
      </span>
      {aberto &&
        createPortal(
          <div
            id={tooltipId}
            role="tooltip"
            className="menu-notif-tooltip"
            style={{ top: pos.top, left: pos.left }}
          >
            {linhas.map((linha) => (
              <p key={linha}>{linha}</p>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
