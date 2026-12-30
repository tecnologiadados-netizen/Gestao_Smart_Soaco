import { useEffect, useRef, useState } from 'react';
import { previewSistemaSrc, rotuloOrigemSistema, type SistemaExterno } from '../../api/sistemasExternos';

const PREVIEW_LARGURA = 1280;
const PREVIEW_ALTURA = 800;

function hostDoLink(url: string): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    return `${parsed.host}${path}`.replace(/\/$/, '');
  } catch {
    return url;
  }
}

function PreviewLogin({ sistema, preview }: { sistema: SistemaExterno; preview: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(0.3);
  const [aoVivo, setAoVivo] = useState(false);
  const [reduzirMovimento, setReduzirMovimento] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduzirMovimento(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const atualizar = () => {
      const w = el.clientWidth || 1;
      const h = el.clientHeight || 1;
      setEscala(Math.max(w / PREVIEW_LARGURA, h / PREVIEW_ALTURA));
    };
    atualizar();
    const observer = new ResizeObserver(atualizar);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={boxRef} className="sistema-card-preview">
      {preview ? (
        <img src={preview} alt={`Prévia da tela de login de ${sistema.nome}`} />
      ) : (
        <div className="sistema-card-preview-vazia">Prévia da tela de login indisponível</div>
      )}
      {!reduzirMovimento && (
        <iframe
          src={sistema.url}
          title={`Prévia ao vivo da tela de login de ${sistema.nome}`}
          tabIndex={-1}
          loading="lazy"
          allow="autoplay; fullscreen"
          className={aoVivo ? 'is-live' : undefined}
          style={{ ['--preview-scale' as string]: String(escala) }}
          onLoad={() => setAoVivo(true)}
        />
      )}
    </div>
  );
}

export default function SistemaExternoCard({ sistema }: { sistema: SistemaExterno }) {
  const preview = previewSistemaSrc(sistema.previewUrl);
  const origem = sistema.origem === 'externo' ? 'externo' : 'interno';
  const descricao =
    sistema.descricao?.trim() ||
    `Sistema ${origem} da rotina. Abra o link para acessar a tela de login.`;
  const [virado, setVirado] = useState(false);

  function abrir() {
    window.open(sistema.url, '_blank', 'noopener,noreferrer');
  }

  return (
    <article
      className={`sistema-card${virado ? ' sistema-card-virado' : ''}`}
      tabIndex={0}
      aria-label={`${sistema.nome}, sistema ${origem}. Passe o mouse para ver a descrição.`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        if (window.matchMedia('(hover: none)').matches) setVirado((v) => !v);
      }}
    >
      <div className="sistema-card-inner">
        <div className="sistema-card-face sistema-card-front">
          <PreviewLogin sistema={sistema} preview={preview} />
          <div className="sistema-card-rodape">
            <div className="min-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="sistema-card-nome truncate text-lg font-semibold">{sistema.nome}</h2>
                <span className={`sistema-card-origem${origem === 'externo' ? ' is-externo' : ''}`}>
                  {rotuloOrigemSistema(origem)}
                </span>
              </div>
              <p className="sistema-card-url truncate text-xs">{hostDoLink(sistema.url)}</p>
              <p className="sistema-card-dica mt-1 text-[11px]">Abre em nova aba</p>
            </div>
            <button type="button" className="sistema-card-abrir" onClick={abrir}>
              Abrir sistema
            </button>
          </div>
        </div>
        <div className="sistema-card-face sistema-card-back">
          <div className="flex flex-wrap items-center gap-2">
            <p className="sistema-card-selo">Sobre o sistema</p>
            <span className={`sistema-card-origem${origem === 'externo' ? ' is-externo' : ''}`}>
              {rotuloOrigemSistema(origem)}
            </span>
          </div>
          <h2 className="sistema-card-nome mt-3 text-2xl font-semibold">{sistema.nome}</h2>
          <p className="sistema-card-desc mt-3 text-sm leading-relaxed">{descricao}</p>
          <p className="sistema-card-url-verso mt-4 truncate text-xs">{sistema.url}</p>
          <button type="button" className="sistema-card-abrir mt-auto" onClick={abrir}>
            Abrir sistema
          </button>
        </div>
      </div>
    </article>
  );
}
