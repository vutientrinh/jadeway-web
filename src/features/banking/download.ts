export function downloadImage(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
}
export function downloadReceipt(text: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  ctx.font = "28px sans-serif";
  const lines: string[] = [];
  for (const row of text.split("\n")) {
    let line = "";
    for (const char of row) {
      if (ctx.measureText(line + char).width > 856) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
    lines.push(line);
  }
  canvas.height = 128 + lines.length * 48;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 960, canvas.height);
  ctx.fillStyle = "#153d34";
  lines.forEach((line, i) => {
    ctx.font = i ? "28px sans-serif" : "bold 38px sans-serif";
    ctx.fillText(line, 52, 80 + i * 48);
  });
  downloadImage(canvas.toDataURL("image/png"), "transfer-receipt.png");
}
