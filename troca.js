/**
 * Módulo de Troca - Supribem PDV
 * Formato do documento: 001111xxxx (10 dígitos, 4 últimos aleatórios)
 */
(function () {
  const PREFIXO_DOC = "001111";

  function gerarDocumentoTroca() {
    const rand = Math.floor(Math.random() * 10000);
    return PREFIXO_DOC + String(rand).padStart(4, "0");
  }

  function formatarMoeda(valor) {
    return Number(valor || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });
  }

  function parseValor(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
    const limpo = String(raw || "")
      .replace(/[^\d,.-]/g, "")
      .replace(/\.(?=\d{3}(\D|$))/g, "")
      .replace(",", ".");
    const num = Number(limpo);
    return Number.isFinite(num) ? num : 0;
  }

  function normalizarDocumento(raw) {
    const digitos = String(raw || "").replace(/\D/g, "");
    if (!digitos) return gerarDocumentoTroca();
    if (digitos.length === 10) return digitos;
    if (digitos.length === 4) return PREFIXO_DOC + digitos.padStart(4, "0");
    return (PREFIXO_DOC + digitos.slice(-4)).slice(0, 10);
  }

  class ModuloTroca {
    constructor(options = {}) {
      this.getTotalCompra =
        typeof options.getTotalCompra === "function"
          ? options.getTotalCompra
          : () => {
              const el = document.querySelector("[data-total-compra], #totalVenda, #subtotal");
              return el ? parseValor(el.textContent || el.value) : 0;
            };
      this.onConfirmar = typeof options.onConfirmar === "function" ? options.onConfirmar : null;
      this.etapa = "IDLE"; // IDLE | DOC | VALOR
      this.docAtual = "";
      this.totalCompra = 0;
      this.aberto = false;

      this._injetarEstilos();
      this._criarModal();
      this._bindEventos();
    }

    _injetarEstilos() {
      if (document.getElementById("troca-modulo-style")) return;
      const style = document.createElement("style");
      style.id = "troca-modulo-style";
      style.textContent = `
        .troca-backdrop{position:fixed;inset:0;background:rgba(6,19,43,.72);display:none;align-items:center;justify-content:center;z-index:9999;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
        .troca-backdrop.ativo{display:flex}
        .troca-card{width:min(440px,94vw);background:#0c1d3d;color:#fff;border:2px solid #f36b00;border-radius:10px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.45)}
        .troca-head{background:#f36b00;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center;font-weight:700;letter-spacing:.4px}
        .troca-body{padding:16px;display:flex;flex-direction:column;gap:12px}
        .troca-doc-box{background:#06132b;border:1px solid #2b4c7e;border-radius:8px;padding:10px 12px;display:flex;justify-content:space-between;align-items:center}
        .troca-doc-label{font-size:12px;color:#93c5fd;text-transform:uppercase}
        .troca-doc-num{font-family:ui-monospace,Consolas,monospace;font-size:20px;font-weight:800;color:#fbbf24;letter-spacing:1.5px}
        .troca-info{display:flex;justify-content:space-between;font-size:14px;color:#cbd5e1}
        .troca-label{font-size:13px;color:#e2e8f0;display:block;margin-bottom:4px}
        .troca-input{width:100%;padding:11px 12px;font-size:18px;font-weight:700;border-radius:8px;border:2px solid #334155;background:#fff;color:#0f172a;outline:none}
        .troca-input:focus{border-color:#f36b00}
        .troca-erro{min-height:18px;font-size:13px;color:#fca5a5;font-weight:600}
        .troca-acoes{display:flex;gap:8px;justify-content:flex-end;margin-top:4px}
        .troca-btn{border:0;border-radius:8px;padding:9px 14px;font-weight:700;cursor:pointer;font-size:13px}
        .troca-btn-sec{background:#1e293b;color:#e2e8f0}
        .troca-btn-pri{background:#f36b00;color:#fff}
        .troca-hint{font-size:12px;color:#94a3b8}
      `;
      document.head.appendChild(style);
    }

    _criarModal() {
      const wrap = document.createElement("div");
      wrap.className = "troca-backdrop";
      wrap.id = "trocaModal";
      wrap.innerHTML = `
        <div class="troca-card" role="dialog" aria-modal="true" aria-labelledby="trocaTitulo">
          <div class="troca-head">
            <span id="trocaTitulo">OPERAÇÃO DE TROCA (T)</span>
            <span id="trocaEtapaBadge">1/2 · DOC</span>
          </div>
          <div class="troca-body">
            <div class="troca-doc-box">
              <div>
                <div class="troca-doc-label">Documento de troca</div>
                <div class="troca-doc-num" id="trocaDocVisivel">0011110000</div>
              </div>
              <button type="button" class="troca-btn troca-btn-sec" id="trocaNovoAleat">Novo</button>
            </div>

            <div class="troca-info">
              <span>Total da compra:</span>
              <strong id="trocaTotalCompra">R$ 0,00</strong>
            </div>

            <div id="trocaCampoDocWrap">
              <label class="troca-label" for="trocaInputDoc">Número do documento (10 dígitos · 001111xxxx)</label>
              <input class="troca-input" id="trocaInputDoc" type="text" inputmode="numeric" maxlength="10" autocomplete="off" />
            </div>

            <div id="trocaCampoValorWrap" hidden>
              <label class="troca-label" for="trocaInputValor">Valor da troca (R$)</label>
              <input class="troca-input" id="trocaInputValor" type="text" inputmode="decimal" autocomplete="off" />
            </div>

            <div class="troca-erro" id="trocaErro"></div>
            <div class="troca-hint">Enter avança/confirma · Esc cancela</div>

            <div class="troca-acoes">
              <button type="button" class="troca-btn troca-btn-sec" id="trocaCancelar">Cancelar</button>
              <button type="button" class="troca-btn troca-btn-pri" id="trocaConfirmar">Avançar</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(wrap);

      this.el = {
        wrap,
        badge: wrap.querySelector("#trocaEtapaBadge"),
        docVisivel: wrap.querySelector("#trocaDocVisivel"),
        totalCompra: wrap.querySelector("#trocaTotalCompra"),
        docWrap: wrap.querySelector("#trocaCampoDocWrap"),
        valorWrap: wrap.querySelector("#trocaCampoValorWrap"),
        inputDoc: wrap.querySelector("#trocaInputDoc"),
        inputValor: wrap.querySelector("#trocaInputValor"),
        erro: wrap.querySelector("#trocaErro"),
        btnNovo: wrap.querySelector("#trocaNovoAleat"),
        btnCancelar: wrap.querySelector("#trocaCancelar"),
        btnConfirmar: wrap.querySelector("#trocaConfirmar"),
      };
    }

    abrir(totalOverride) {
      const total = typeof totalOverride === "number" ? totalOverride : parseValor(this.getTotalCompra());
      if (total <= 0) {
        this.el.erro.textContent = "Passe os produtos antes de lançar a troca.";
      } else {
        this.el.erro.textContent = "";
      }

      this.totalCompra = total;
      this.docAtual = gerarDocumentoTroca();
      this.etapa = "DOC";
      this.aberto = true;

      this.el.totalCompra.textContent = formatarMoeda(this.totalCompra);
      this.el.docVisivel.textContent = this.docAtual;
      this.el.inputDoc.value = this.docAtual;
      this.el.inputValor.value = "";

      this._atualizarEtapaUI();
      this.el.wrap.classList.add("ativo");
      setTimeout(() => {
        this.el.inputDoc.focus();
        this.el.inputDoc.select();
      }, 10);
    }

    fechar() {
      this.aberto = false;
      this.etapa = "IDLE";
      this.el.wrap.classList.remove("ativo");
      this.el.erro.textContent = "";
    }

    _atualizarEtapaUI() {
      if (this.etapa === "DOC") {
        this.el.badge.textContent = "1/2 · DOC";
        this.el.docWrap.hidden = false;
        this.el.valorWrap.hidden = true;
        this.el.btnConfirmar.textContent = "Avançar";
      } else {
        this.el.badge.textContent = "2/2 · VALOR";
        this.el.docWrap.hidden = true;
        this.el.valorWrap.hidden = false;
        this.el.btnConfirmar.textContent = "Confirmar Troca";
      }
    }

    _avancarOuConfirmar() {
      this.el.erro.textContent = "";

      if (this.etapa === "DOC") {
        const doc = normalizarDocumento(this.el.inputDoc.value);
        if (!/^001111\d{4}$/.test(doc)) {
          this.el.erro.textContent = "Documento deve seguir o padrão 001111xxxx (10 dígitos).";
          return;
        }
        this.docAtual = doc;
        this.el.docVisivel.textContent = doc;
        this.el.inputDoc.value = doc;
        this.etapa = "VALOR";
        this._atualizarEtapaUI();

        // Sugere o total da compra se ainda não houver valor digitado
        if (!this.el.inputValor.value && this.totalCompra > 0) {
          this.el.inputValor.value = this.totalCompra.toFixed(2).replace(".", ",");
        }
        setTimeout(() => {
          this.el.inputValor.focus();
          this.el.inputValor.select();
        }, 10);
        return;
      }

      const valorTroca = parseValor(this.el.inputValor.value);
      if (valorTroca <= 0) {
        this.el.erro.textContent = "Informe um valor de troca maior que zero.";
        return;
      }
      if (this.totalCompra > 0 && valorTroca > this.totalCompra + 0.009) {
        this.el.erro.textContent = `Valor da troca não pode passar de ${formatarMoeda(this.totalCompra)}.`;
        return;
      }

      const saldoRestante = Math.max(0, Number((this.totalCompra - valorTroca).toFixed(2)));
      const payload = {
        documento: this.docAtual,
        valorTroca: Number(valorTroca.toFixed(2)),
        totalCompra: Number(this.totalCompra.toFixed(2)),
        saldoRestante,
        criadoEm: new Date().toISOString(),
      };

      document.dispatchEvent(new CustomEvent("supribem:troca-confirmada", { detail: payload }));
      if (this.onConfirmar) this.onConfirmar(payload);
      this.fechar();
    }

    _bindEventos() {
      this.el.btnNovo.addEventListener("click", () => {
        this.docAtual = gerarDocumentoTroca();
        this.el.docVisivel.textContent = this.docAtual;
        this.el.inputDoc.value = this.docAtual;
        this.el.inputDoc.focus();
      });

      this.el.inputDoc.addEventListener("input", () => {
        const doc = normalizarDocumento(this.el.inputDoc.value);
        this.el.docVisivel.textContent = doc;
      });

      this.el.btnCancelar.addEventListener("click", () => this.fechar());
      this.el.btnConfirmar.addEventListener("click", () => this._avancarOuConfirmar());

      [this.el.inputDoc, this.el.inputValor].forEach((inp) => {
        inp.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            this._avancarOuConfirmar();
          } else if (e.key === "Escape") {
            e.preventDefault();
            this.fechar();
          }
        });
      });

      document.addEventListener("keydown", (e) => {
        const tag = (e.target && e.target.tagName) || "";
        const digitandoEmCampo = /INPUT|TEXTAREA|SELECT/.test(tag);

        if (this.aberto && e.key === "Escape") {
          e.preventDefault();
          this.fechar();
          return;
        }

        if (!this.aberto && !digitandoEmCampo && e.key.toLowerCase() === "t") {
          e.preventDefault();
          this.abrir();
        }
      });
    }
  }

  window.ModuloTroca = ModuloTroca;
  window.trocaPDV = new ModuloTroca();
})();
