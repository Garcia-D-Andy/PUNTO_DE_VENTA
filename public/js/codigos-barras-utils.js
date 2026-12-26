// ============================================================
// Utilidades de códigos de barras (cliente)
// - Genera SVGs EAN-13 (códigos internos y proveedor 12/13 dígitos)
// - Genera SVGs Code 39 para códigos alfanuméricos
// - Pide al servidor el siguiente código interno único
// La misma lógica de EAN-13/Code 39 vive en index.js para las etiquetas.
// ============================================================
(function (global) {
  const PATRONES_EAN_L = [
    "0001101", "0011001", "0010011", "0111101", "0100011",
    "0110001", "0101111", "0111011", "0110111", "0001011",
  ];
  const PATRONES_EAN_R = [
    "1110010", "1100110", "1101100", "1000010", "1011100",
    "1001110", "1010000", "1000100", "1001000", "1110100",
  ];
  const PATRONES_EAN_G = PATRONES_EAN_R.map((p) => p.split("").reverse().join(""));
  const PARIDAD_EAN_13 = [
    "LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
    "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL",
  ];

  // Code 39: 9 elementos (barra, espacio, barra, ...), n = angosto, w = ancho.
  const PATRONES_CODE39 = {
    "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn",
    "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw",
    "8": "wnnwnnwnn", "9": "nnwwnnwnn",
    A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw",
    E: "wnnnwwnnn", F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn",
    I: "nnwnnwwnn", J: "nnnnwwwnn", K: "wnnnnnnww", L: "nnwnnnnww",
    M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn", P: "nnwnwnnwn",
    Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
    U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw",
    Y: "wwnnwnnnn", Z: "nwwnwnnnn",
    "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn",
    "$": "nwnwnwnnn", "/": "nwnwnnnwn", "+": "nwnnnwnwn", "%": "nnnwnwnwn",
    "*": "nwnnwnwnn",
  };

  function normalizarCodigo(texto) {
    return String(texto ?? "").trim().toLowerCase();
  }

  function calcularDigitoEan13(doc12) {
    const digitos = String(doc12 ?? "").replace(/\D/g, "");
    if (digitos.length !== 12) return null;
    let suma = 0;
    for (let i = 0; i < 12; i++) {
      suma += Number(digitos[i]) * (i % 2 === 0 ? 1 : 3);
    }
    return String((10 - (suma % 10)) % 10);
  }

  function generarEan13(doc12) {
    const base = String(doc12 ?? "").replace(/\D/g, "");
    if (base.length !== 12) return null;
    return base + calcularDigitoEan13(base);
  }

  function esEan13Valido(codigo) {
    const texto = String(codigo ?? "");
    if (!/^\d{13}$/.test(texto)) return false;
    return calcularDigitoEan13(texto.slice(0, 12)) === texto[12];
  }

  function codificarEan13(digitos) {
    const primero = Number(digitos[0]);
    const paridad = PARIDAD_EAN_13[primero];
    let bits = "101";
    for (let i = 1; i <= 6; i++) {
      const d = Number(digitos[i]);
      bits += paridad[i - 1] === "G" ? PATRONES_EAN_G[d] : PATRONES_EAN_L[d];
    }
    bits += "01010";
    for (let i = 7; i <= 12; i++) {
      bits += PATRONES_EAN_R[Number(digitos[i])];
    }
    bits += "101";
    return bits;
  }

  function generarSvgEan13(codigo) {
    const texto = String(codigo ?? "").trim();
    if (!/^\d+$/.test(texto)) return null;
    let digitos = null;
    if (texto.length === 13 && esEan13Valido(texto)) {
      digitos = texto;
    } else if (texto.length === 12) {
      const completo = generarEan13(texto);
      if (!completo) return null;
      digitos = completo;
    } else {
      return null;
    }

    const bits = codificarEan13(digitos);
    const altoBarra = 54;
    const zonaSilencio = 11;
    const anchoTotal = bits.length + zonaSilencio * 2;
    let rects = "";
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] !== "1") continue;
      const esGuarda =
        i < 3 || (i >= 45 && i < 50) || i >= 92;
      const alto = esGuarda ? altoBarra + 5 : altoBarra;
      rects += `<rect x="${zonaSilencio + i}" y="0" width="1" height="${alto}"/>`;
    }
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${anchoTotal} 62" ` +
      `preserveAspectRatio="none" role="img" aria-label="Código de barras ${digitos}">` +
      `<rect x="0" y="0" width="${anchoTotal}" height="62" fill="#ffffff"/>` +
      `<g fill="#000000" shape-rendering="crispEdges">${rects}</g>` +
      `</svg>`;
    return { svg, formato: "EAN-13", texto: digitos };
  }

  function generarSvgCode39(codigoOriginal) {
    const crudo = String(codigoOriginal ?? "").trim();
    if (!crudo) return null;
    const codigo = crudo.toUpperCase();
    for (const caracter of codigo) {
      if (!PATRONES_CODE39[caracter] || caracter === "*") return null;
    }

    const secuencia = `*${codigo}*`;
    const anchoAngosto = 1;
    const anchoAncho = 3;
    const altoBarra = 54;
    let x = 10;
    let rects = "";
    for (let i = 0; i < secuencia.length; i++) {
      const patron = PATRONES_CODE39[secuencia[i]];
      for (let j = 0; j < patron.length; j++) {
        const ancho = patron[j] === "w" ? anchoAncho : anchoAngosto;
        if (j % 2 === 0) {
          rects += `<rect x="${x}" y="0" width="${ancho}" height="${altoBarra}"/>`;
        }
        x += ancho;
      }
      if (i < secuencia.length - 1) x += anchoAngosto;
    }
    const anchoTotal = x + 10;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${anchoTotal} 62" ` +
      `preserveAspectRatio="none" role="img" aria-label="Código de barras ${codigo}">` +
      `<rect x="0" y="0" width="${anchoTotal}" height="62" fill="#ffffff"/>` +
      `<g fill="#000000" shape-rendering="crispEdges">${rects}</g>` +
      `</svg>`;
    return { svg, formato: "Code 39", texto: codigo };
  }

  function generarSvgCodigoBarras(codigo) {
    const texto = String(codigo ?? "").trim();
    if (!texto) return null;
    if (/^\d{12,13}$/.test(texto)) {
      const ean = generarSvgEan13(texto);
      if (ean) return ean;
    }
    return generarSvgCode39(texto);
  }

  async function generarCodigoBarrasInterno(input, boton, opciones = {}) {
    if (!input) return null;
    const valorActual = String(input.value ?? "").trim();
    if (valorActual && opciones.confirmar !== false && typeof global.confirm === "function") {
      const reemplazar = global.confirm(
        `El campo ya tiene el código "${valorActual}".\n¿Deseas reemplazarlo por un código interno nuevo?`
      );
      if (!reemplazar) return null;
    }

    const textoOriginal = boton ? boton.textContent : "";
    if (boton) {
      boton.disabled = true;
      boton.textContent = "Generando...";
    }
    try {
      const respuesta = await fetch("/api/codigos-barras/generar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(cuerpo.error || `No se pudo generar el código (HTTP ${respuesta.status}).`);
      }
      const codigo = String(cuerpo.codigo || "").trim();
      if (!codigo) throw new Error("El servidor no devolvió un código válido.");
      input.value = codigo;
      input.dataset.origen = "interno";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
      try {
        input.select();
      } catch (error) {
        // algunos navegadores móviles no permiten select()
      }
      if (typeof opciones.onGenerado === "function") opciones.onGenerado(codigo, cuerpo);
      return codigo;
    } catch (error) {
      console.error("No se pudo generar el código interno:", error);
      if (typeof opciones.onError === "function") {
        opciones.onError(error);
      } else if (typeof global.alert === "function") {
        global.alert(error.message || "No se pudo generar el código interno.");
      }
      return null;
    } finally {
      if (boton) {
        boton.disabled = false;
        boton.textContent = textoOriginal || "Generar";
      }
    }
  }

  global.CodigosBarrasPOS = {
    normalizarCodigo,
    calcularDigitoEan13,
    generarEan13,
    esEan13Valido,
    generarSvgEan13,
    generarSvgCode39,
    generarSvgCodigoBarras,
    generarCodigoBarrasInterno,
  };
})(typeof window !== "undefined" ? window : globalThis);
