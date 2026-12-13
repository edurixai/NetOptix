const bannerLines = [
  "██╗  ██╗ ███████╗ ████████╗  ██████╗  ██████╗  ████████╗ ██╗ ██╗  ██╗",
  "████╗██║ ██╔════╝ ╚══██╔══╝ ██╔═══██╗ ██╔══██╗ ╚══██╔══╝ ██║ ╚██╗██╔╝",
  "██╔████║ █████╗      ██║    ██║   ██║ ██████╔╝    ██║    ██║  ╚███╔╝ ",
  "██║╚███║ ██╔═══╝     ██║    ██║   ██║ ██╔═══╝     ██║    ██║  ██╔██╗ ",
  "██║ ╚██║ ███████╗    ╚═╝    ╚██████╔╝ ██║         ╚═╝    ██║ ██╔╝ ██╗"
];

const startColor = { r: 50, g: 150, b: 250 };   // Electric Blue
const midColor = { r: 160, g: 80, b: 240 };    // Violet/Purple
const endColor = { r: 250, g: 80, b: 150 };    // Rose Pink

function interpolateRGB(ratio) {
  let r, g, b;
  if (ratio < 0.5) {
    const t = ratio * 2;
    r = Math.round(startColor.r + t * (midColor.r - startColor.r));
    g = Math.round(startColor.g + t * (midColor.g - startColor.g));
    b = Math.round(startColor.b + t * (midColor.b - startColor.b));
  } else {
    const t = (ratio - 0.5) * 2;
    r = Math.round(midColor.r + t * (endColor.r - midColor.r));
    g = Math.round(midColor.g + t * (endColor.g - midColor.g));
    b = Math.round(midColor.b + t * (endColor.b - midColor.b));
  }
  return { r, g, b };
}

function printBanner() {
  bannerLines.forEach((line) => {
    let coloredLine = "";
    for (let col = 0; col < line.length; col++) {
      const char = line[col];
      const ratio = col / (line.length - 1);
      const color = interpolateRGB(ratio);
      coloredLine += `\x1b[38;2;${color.r};${color.g};${color.b}m${char}`;
    }
    console.log(coloredLine + "\x1b[0m");
  });
}

if (require.main === module) {
  printBanner();
}

module.exports = { printBanner };
