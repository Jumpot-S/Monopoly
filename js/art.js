/* ภาพวาด SVG ของตึก ตัวหมาก และปกเกม (วาดเองทั้งหมด) */
(function (root) {
  const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;
  const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  const poly = (pts, fill) => `<polygon points="${pts}" fill="${fill}"/>`;
  const windows = (x, y, cols, rows) => Array.from({ length: cols * rows }, (_, k) =>
    rect(x + (k % cols) * 6, y + Math.floor(k / cols) * 6, 3.5, 3.5, '#fff3b0')).join('');
  const line = 'stroke="#3b2417" stroke-width="1" stroke-linejoin="round"';

  // ระดับ 1 บ้าน, 2 ตึกแถว, 3 คอนโด, 4 โรงแรม ทาสีตามเจ้าของ
  const shapes = (color) => [
    '',
    `<g ${line}>${rect(10, 18, 20, 13, color)}${poly('7,19 20,8 33,19', '#b5432f')}</g>${rect(17, 23, 6, 8, '#fff3b0')}`,
    `<g ${line}>${rect(6, 11, 28, 20, color)}${rect(4, 8, 32, 4, '#b5432f')}</g>${windows(10, 15, 4, 1)}${windows(10, 23, 4, 1)}`,
    `<g ${line}>${rect(11, 3, 18, 28, color)}${rect(5, 15, 7, 16, color)}${rect(28, 19, 7, 12, color)}</g>${windows(13.5, 6, 3, 4)}`,
    `<g ${line}>${rect(4, 14, 32, 17, color)}${rect(12, 7, 16, 8, color)}${poly('10,8 20,1 30,8', '#f7c948')}</g>${windows(8, 17, 5, 1)}${windows(14, 9, 2, 1)}${rect(16, 24, 8, 7, '#f7c948')}`,
  ];
  const building = (level, color) => (level ? svg(40, 32, shapes(color)[level]) : '');

  const pawn = (color) => svg(24, 32, `<g fill="${color}" stroke="#fff" stroke-width="1.6"><path d="M4 30c0-9 5-10 6-15h4c1 5 6 6 6 15z"/><circle cx="12" cy="9" r="7"/></g><circle cx="9.5" cy="6.5" r="2" fill="#fff8"/>`);

  const cover = () => svg(120, 80, [[1, 6, '#59c3ee'], [2, 32, '#27a45c'], [3, 61, '#e23b3b'], [4, 88, '#f59331']]
    .map(([l, x, c]) => `<svg x="${x}" y="${50 - l * 6}" width="${22 + l * 2}" height="${20 + l * 6}" viewBox="0 0 40 32" preserveAspectRatio="xMidYMax meet">${shapes(c)[l]}</svg>`).join('') +
    rect(2, 70, 116, 4, '#f7c948'));

  root.ART = { building, pawn, cover };
})(this);
