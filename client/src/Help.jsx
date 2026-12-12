import { useEffect, useRef } from 'react';
const LEGEND = [
  ['The light at the top', 'Every hill ends at one tall lamp with a column of light above it, visible from anywhere. The hill is climbed when every player stands beside it.'],
  ['Lamps in the ledges', 'Rock ledges cross the slope. A lamp marks each gap you can walk through, one on each side of the stream.'],
  ['Strayed companions', 'Their lantern pulses orange through the dark when you are near. Walk up to them, or call out when close, and they follow in a line behind you.'],
  ['Question stones', 'A small rock with a blue light over it, three on every hill and marked on the map. Walk up to one to answer a question about Isha. The clock keeps running while you think.'],
  ['Elephants', 'They cross the hill in single file and harm no one. You cannot pass until they have gone.'],
  ['Carved stones', 'They stand beside the stepping stones, the only places to cross the stream.'],
  ['Rings of light', 'A teammate has called out from that spot.'],
];
const HILLS = [
  ['Vellai Vinayagar Hill', 'Rock ledges across the slope, with a lamp at each way through.'],
  ['Pambatti Sunai Hill', 'Vazhuku Paarai, the slippery rock: step on it and you slide the way you were going until something stops you.'],
  ['Kai Thatti Sunai Hill', 'A wide stream and spring pools to walk round, and ledges set closer together.'],
  ['Ottar Samadhi Hill', 'Boulders everywhere, and elephant herds crossing every few moments.'],
  ['Bheeman Kali Urundai Hill', 'A flatter stretch with no ledges and no lamps, only great rounded rocks in the mist.'],
  ['Aandi Sunai Hill', 'Open ground with few trees. Gusts of wind push you back down the trail.'],
  ['Velliangiri Summit', 'The steepest climb: ledge upon ledge, in mist and wind, to the one light at the top.'],
];

// A button that opens the instructions. `hotkey` also opens them with the H key.
export default function Help({ className = 'btn ghost', hotkey = false }) {
  const ref = useRef(null);
  // Focus the text, not the Close button, so arrow keys and Page Down scroll it
  const open = () => { ref.current.showModal(); ref.current.querySelector('.help-body').focus(); };
  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e) => {
      if (e.key.toLowerCase() !== 'h' || e.repeat) return;
      ref.current.open ? ref.current.close() : open();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hotkey]);

  return (
    <>
      <button type="button" className={className} onClick={(e) => { e.currentTarget.blur(); open(); }}>How to play</button>
      <dialog ref={ref} className="help" onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
        <header>
          <h2>How to play</h2>
          <form method="dialog"><button className="btn">Close</button></form>
        </header>
        <div className="help-body" tabIndex={-1}>
          <section>
            <h3>The aim</h3>
            <p>You are a group of one to four trekkers climbing the seven hills of Velliangiri by night.
              On each hill, find the companions who strayed and get everyone to the light at the top before time runs out.
              Nothing can hurt you. If night catches you, you simply go on to the next hill with a lower score.</p>
          </section>
          <section>
            <h3>Controls</h3>
            <dl className="help-keys">
              <div><dt><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrow keys</dt><dd>Walk</dd></div>
              <div><dt><kbd>Space</kbd></dt><dd>Call out. Your group sees rings where you are, strayed companions close by come to you, and for a few seconds the map shows where every strayed companion is.</dd></div>
              <div><dt><kbd>V</kbd></dt><dd>Switch between the view from above and first person. In first person, <kbd>A</kbd> and <kbd>D</kbd> turn you and <kbd>W</kbd> walks forward. Click or drag on the view to look around with the mouse (<kbd>Esc</kbd> lets the mouse go); on a phone, drag to look.</dd></div>
              <div><dt><kbd>H</kbd></dt><dd>Open or close this help during a climb</dd></div>
              <div><dt><kbd>M</kbd></dt><dd>Sound on or off</dd></div>
            </dl>
          </section>
          <section>
            <h3>What you will meet</h3>
            <ul className="help-legend">
              {LEGEND.map(([name, text]) => <li key={name}><div><strong>{name}</strong><p>{text}</p></div></li>)}
            </ul>
          </section>
          <section>
            <h3>Climbing a hill, step by step</h3>
            <ol>
              <li>You start on the trail at the foot of the hill. The top is uphill and across the stream.</li>
              <li>Look for lamp glow in the dark: each one is a way through the next ledge.</li>
              <li>Pick up strayed companions as you go. They cannot cross water or rock, and they stop if you get too far ahead.</li>
              <li>Cross the stream on stepping stones, or along the trail at the bottom.</li>
              <li>Gather at the tall lamp. When every player is there, the hill is climbed and the companions with you count.</li>
            </ol>
          </section>
          <section>
            <h3>Walking as a group</h3>
            <ul>
              <li>Your lantern grows for every teammate within a few steps. Mist shrinks it, so closeness matters more as the night goes on.</li>
              <li>Split up to search, then call out to find each other again.</li>
              <li>Thickets halve your pace. Each hill adds an obstacle of its own; they are listed below.</li>
            </ul>
          </section>
          <section>
            <h3>Score</h3>
            <dl className="help-score">
              <div><dt>Each companion brought to the top</dt><dd>100</dd></div>
              <div><dt>The group arrives</dt><dd>200</dd></div>
              <div><dt>No companion left behind</dt><dd>300</dd></div>
              <div><dt>Each second to spare</dt><dd>2</dd></div>
              <div><dt>Each right answer, at a question stone or between hills, from each trekker</dt><dd>50</dd></div>
              <div><dt>Group bonus: every trekker in a group of two or more answers the same question right</dt><dd>100</dd></div>
            </dl>
            <p>Scores add up across the seven hills. Your Kul's total goes on the leaderboard.
              Each hill unlocks once you have climbed the one below it, and your progress is saved under your user ID. If night catches you, try the same hill again.</p>
          </section>
          <section>
            <h3>The seven hills and their obstacles</h3>
            <ol className="help-hills">
              {HILLS.map(([name, note]) => <li key={name}><strong>{name}.</strong> <span>{note}</span></li>)}
            </ol>
          </section>
        </div>
      </dialog>
    </>
  );
}
