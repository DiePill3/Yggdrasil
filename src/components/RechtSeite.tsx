// Offene Seiten (P29): Impressum, Datenschutz, Nutzungsregeln und „Inhalt melden“, ohne Anmeldung lesbar.
import { useEffect, useState } from 'react';
import { datum } from '../konten';
import { markdownHtml, rechtApi, seiteHref } from '../recht';
import type { OffeneSeite, SeiteText } from '../recht';
import { SEITEN, SEITEN_NAMEN } from '../rechtliches.mjs';
import { MeldeFormular } from './Melden';
import '../styles/recht.css';

const NAMEN: Record<OffeneSeite, string> = { ...SEITEN_NAMEN, melden: 'Inhalt melden' };

export default function RechtSeite({ seite }: { seite: OffeneSeite }) {
  useEffect(() => {
    document.title = `${NAMEN[seite]} – Yggdrasil`;
    window.scrollTo(0, 0);
  }, [seite]);
  return (
    <div className="re-seite">
      <header className="re-kopf">
        <a href="#/">📖 Yggdrasil</a>
        <nav aria-label="Rechtliches">
          {[...SEITEN, 'melden' as const].map((s) => (
            <a key={s} href={seiteHref(s)} aria-current={s === seite ? 'page' : undefined}>
              {NAMEN[s]}
            </a>
          ))}
        </nav>
      </header>
      <main>
        <h1>{NAMEN[seite]}</h1>
        {seite === 'melden' ? (
          <>
            <p>Hier meldest du dem Betreiber Inhalte, die gegen Gesetze oder die Nutzungsregeln verstoßen. Ein Konto brauchst du dafür nicht.</p>
            <MeldeFormular />
          </>
        ) : (
          <Text key={seite} seite={seite} />
        )}
      </main>
    </div>
  );
}

function Text({ seite }: { seite: Exclude<OffeneSeite, 'melden'> }) {
  const [s, setS] = useState<SeiteText | null>(null);
  const [fehler, setFehler] = useState('');
  useEffect(() => {
    rechtApi.seite(seite).then(setS, (e) => setFehler((e as Error).message));
  }, [seite]);
  if (!s) return <p className={fehler ? 're-fehler' : 'leise'}>{fehler || 'Lade …'}</p>;
  if (!s.text) return <p className="leise">Der Betreiber hat diese Seite noch nicht ausgefüllt.</p>;
  return (
    <>
      <p className="leise">
        Stand {datum(s.stand!)}, Fassung {s.fassung}
      </p>
      <div className="re-text" dangerouslySetInnerHTML={{ __html: markdownHtml(s.text) }} />
    </>
  );
}
