export function compareDecimal(a, b) {
  const parts = (value) => {
    const m = String(value).match(
      /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i,
    );
    if (!m) return null;
    const fraction = m[3] || "";
    let digits = ((m[2] || "") + fraction).replace(/^0+/, "") || "0";
    return {
      negative: m[1] === "-" && digits !== "0",
      digits,
      scale: fraction.length - Number(m[4] || 0),
    };
  };
  const x = parts(a),
    y = parts(b);
  if (!x || !y) return String(a).localeCompare(String(b));
  if (x.negative !== y.negative) return x.negative ? -1 : 1;
  const sign = x.negative ? -1 : 1;
  if (x.digits === "0" && y.digits === "0") return 0;
  if (x.digits === "0") return -sign;
  if (y.digits === "0") return sign;
  const magnitude = x.digits.length - x.scale - (y.digits.length - y.scale);
  if (magnitude) return Math.sign(magnitude) * sign;
  const length = Math.max(x.digits.length, y.digits.length),
    left = x.digits.padEnd(length, "0"),
    right = y.digits.padEnd(length, "0");
  return left === right ? 0 : (left < right ? -1 : 1) * sign;
}
