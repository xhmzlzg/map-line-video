import React, {useEffect, useState} from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';

const FACES = [
  {family: 'Ma Shan Zheng', weight: 400, file: 'ma-shan-zheng-chinese-simplified-400-normal.woff2'},
  {family: 'Ma Shan Zheng', weight: 400, file: 'ma-shan-zheng-latin-400-normal.woff2'},
  {family: 'Noto Sans SC', weight: 400, file: 'noto-sans-sc-chinese-simplified-400-normal.woff2'},
  {family: 'Noto Sans SC', weight: 400, file: 'noto-sans-sc-latin-400-normal.woff2'},
  {family: 'Noto Sans SC', weight: 700, file: 'noto-sans-sc-chinese-simplified-700-normal.woff2'},
  {family: 'Noto Sans SC', weight: 700, file: 'noto-sans-sc-latin-700-normal.woff2'},
  {family: 'JetBrains Mono', weight: 400, file: 'jetbrains-mono-latin-400-normal.woff2'},
  {family: 'JetBrains Mono', weight: 700, file: 'jetbrains-mono-latin-700-normal.woff2'},
];

let injected = false;

const injectFaces = () => {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const css = FACES.map(
    (f) =>
      `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:block;src:url('${staticFile(
        'fonts/' + f.file
      )}') format('woff2');}`
  ).join('\n');
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);
};

export const FontsGate = ({children}) => {
  const [ready, setReady] = useState(false);
  const [handle] = useState(() => delayRender('load-fonts'));

  useEffect(() => {
    injectFaces();
    const loads = FACES.map((f) => document.fonts.load(`${f.weight} 48px "${f.family}"`));
    Promise.all(loads)
      .then(() => document.fonts.ready)
      .then(() => {
        setReady(true);
        continueRender(handle);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return ready ? children : null;
};
