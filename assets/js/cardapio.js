const el = (id) => document.getElementById(id);

let config = { whatsapp: "", instagram: "", aberto: true, taxa_entrega: 0, dias_antecedencia: 2 };
let categorias = [];
let doces = [];
let filtro = null;
let carrinho = lerLocal("dv-carrinho", []);
let doceAberto = null;
let quantidade = 1;

const EMOJIS = { Bolos: "🎂", Mousses: "🍮", "Palha italiana": "🍫", Docinhos: "🍬" };

// ===== CARREGAR =====
async function carregar() {
    const [resConfig, resCategorias, resDoces] = await Promise.all([
        db.from("dv_config").select("*").eq("id", 1).single(),
        db.from("dv_categorias").select("*").order("ordem").order("nome"),
        db.from("dv_doces").select("*").order("destaque", { ascending: false }).order("ordem").order("nome")
    ]);

    if (resConfig.error || resCategorias.error || resDoces.error) {
        el("lista-doces").innerHTML = `<p class="erro">Não foi possível carregar o cardápio. Atualize a página.</p>`;
        return;
    }

    config = resConfig.data;
    categorias = resCategorias.data.filter((c) => resDoces.data.some((d) => d.categoria_id === c.id));
    doces = resDoces.data;

    aplicarConfig();
    desenharFiltros();
    desenharDoces();
    limparCarrinho();
    atualizarCarrinho();
}

function aplicarConfig() {
    el("aviso-fechado").hidden = config.aberto;
    el("link-whatsapp").href = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent("Olá! Vim pelo site da Confeitaria DV.")}`;
    el("link-instagram").href = `https://instagram.com/${config.instagram.replace("@", "")}`;
    const dias = config.dias_antecedencia;
    el("texto-encomenda").textContent = dias > 0
        ? `Bolos e docinhos feitos para a data que você escolher, com ${dias} ${dias === 1 ? "dia" : "dias"} de antecedência.`
        : "Bolos e docinhos feitos especialmente para a data que você escolher.";
}

// ===== VITRINE =====
function desenharFiltros() {
    const botoes = [{ id: null, nome: "Todos" }, ...categorias];
    el("filtros").innerHTML = botoes.map((c) =>
        `<button type="button" class="chip ${filtro === c.id ? "ativo" : ""}" data-filtro="${c.id ?? ""}">${escapar(c.nome)}</button>`
    ).join("");
}

function nomeCategoria(id) {
    return categorias.find((c) => c.id === id)?.nome || "";
}

function menorPreco(doce) {
    return doce.opcoes.length ? Math.min(...doce.opcoes.map((o) => Number(o.preco))) : Number(doce.preco);
}

function fotoDoce(doce, classe = "") {
    return doce.foto_url
        ? `<img src="${escapar(doce.foto_url)}" alt="${escapar(doce.nome)}" loading="lazy" class="${classe}">`
        : `<div class="sem-foto ${classe}" aria-hidden="true">${EMOJIS[nomeCategoria(doce.categoria_id)] || "🧁"}</div>`;
}

function desenharDoces() {
    const lista = doces.filter((d) => filtro === null || d.categoria_id === filtro);
    if (!lista.length) {
        el("lista-doces").innerHTML = `<p class="carregando">Nenhum doce por aqui ainda.</p>`;
        return;
    }

    el("lista-doces").innerHTML = lista.map((d) => `
        <article class="doce ${d.disponivel ? "" : "esgotado"}">
            <button type="button" class="doce-botao" data-doce="${d.id}" ${d.disponivel ? "" : "disabled"}>
                <div class="doce-foto">
                    ${fotoDoce(d)}
                    <span class="selo ${d.tipo}">${d.tipo === "encomenda" ? "Sob encomenda" : "Pronta-entrega"}</span>
                    ${d.disponivel ? "" : `<span class="selo-esgotado">Esgotado</span>`}
                </div>
                <div class="doce-info">
                    <h3>${escapar(d.nome)}</h3>
                    ${d.descricao ? `<p>${escapar(d.descricao)}</p>` : ""}
                    <div class="doce-preco">
                        <span>${d.opcoes.length ? "a partir de " : ""}<strong>${formatarPreco(menorPreco(d))}</strong></span>
                        ${d.disponivel ? `<span class="mais">+</span>` : ""}
                    </div>
                </div>
            </button>
        </article>`).join("");
}

// ===== MODAL DO DOCE =====
function abrirDoce(id) {
    doceAberto = doces.find((d) => d.id === id);
    quantidade = 1;
    el("doce-foto").innerHTML = fotoDoce(doceAberto);
    el("doce-nome").textContent = doceAberto.nome;
    el("doce-descricao").textContent = doceAberto.descricao || "";
    el("doce-tipo").textContent = doceAberto.tipo === "encomenda"
        ? `Sob encomenda · ${config.dias_antecedencia} ${config.dias_antecedencia === 1 ? "dia" : "dias"} de antecedência`
        : "Pronta-entrega";
    el("doce-tipo").className = `selo ${doceAberto.tipo}`;

    el("doce-opcoes").hidden = !doceAberto.opcoes.length;
    el("lista-opcoes").innerHTML = doceAberto.opcoes.map((o, i) => `
        <label class="opcao">
            <input type="radio" name="opcao" value="${i}" ${i === 0 ? "checked" : ""}>
            <span>${escapar(o.nome)}</span>
            <strong>${formatarPreco(o.preco)}</strong>
        </label>`).join("");

    atualizarModal();
    abrir("modal-doce");
}

function opcaoEscolhida() {
    const marcada = document.querySelector("input[name=opcao]:checked");
    return marcada ? Number(marcada.value) : null;
}

function precoEscolhido() {
    const i = opcaoEscolhida();
    return i === null ? Number(doceAberto.preco) : Number(doceAberto.opcoes[i].preco);
}

function atualizarModal() {
    el("quantidade").textContent = quantidade;
    el("preco-adicionar").textContent = formatarPreco(precoEscolhido() * quantidade);
}

function adicionarAoCarrinho() {
    const opcao = opcaoEscolhida();
    const chave = `${doceAberto.id}-${opcao ?? "x"}`;
    const existente = carrinho.find((item) => item.chave === chave);
    if (existente) existente.qtd = Math.min(existente.qtd + quantidade, 99);
    else carrinho.push({ chave, doceId: doceAberto.id, opcao, qtd: quantidade });

    salvarLocal("dv-carrinho", carrinho);
    fechar();
    atualizarCarrinho();
    aviso(`${doceAberto.nome} adicionado ao pedido`);
}

// ===== CARRINHO =====
function itensDoCarrinho() {
    return carrinho.map((item) => {
        const doce = doces.find((d) => d.id === item.doceId);
        if (!doce) return null;
        const opcao = item.opcao !== null ? doce.opcoes[item.opcao] : null;
        return {
            ...item,
            doce,
            nome: opcao ? `${doce.nome} - ${opcao.nome}` : doce.nome,
            preco: Number(opcao ? opcao.preco : doce.preco)
        };
    }).filter(Boolean);
}

function limparCarrinho() {
    carrinho = itensDoCarrinho()
        .filter((i) => i.doce.disponivel && (i.opcao === null || i.doce.opcoes[i.opcao]))
        .map(({ chave, doceId, opcao, qtd }) => ({ chave, doceId, opcao, qtd }));
    salvarLocal("dv-carrinho", carrinho);
}

function subtotal() {
    return itensDoCarrinho().reduce((soma, i) => soma + i.preco * i.qtd, 0);
}

function temEncomenda() {
    return itensDoCarrinho().some((i) => i.doce.tipo === "encomenda");
}

function alterarQuantidade(chave, mudanca) {
    const item = carrinho.find((i) => i.chave === chave);
    item.qtd += mudanca;
    if (item.qtd <= 0) carrinho = carrinho.filter((i) => i.chave !== chave);
    salvarLocal("dv-carrinho", carrinho);
    atualizarCarrinho();
}

function atualizarCarrinho() {
    const itens = itensDoCarrinho();
    const qtd = itens.reduce((s, i) => s + i.qtd, 0);

    el("barra-carrinho").hidden = qtd === 0 || !el("gaveta").hidden;
    el("barra-qtd").textContent = `${qtd} ${qtd === 1 ? "item" : "itens"}`;
    el("barra-total").textContent = formatarPreco(subtotal());
    el("subtotal").textContent = formatarPreco(subtotal());
    el("continuar").disabled = qtd === 0;

    el("lista-carrinho").innerHTML = itens.length
        ? itens.map((i) => `
            <li>
                <div>
                    <strong>${escapar(i.nome)}</strong>
                    <small>${i.doce.tipo === "encomenda" ? "Sob encomenda" : "Pronta-entrega"} · ${formatarPreco(i.preco * i.qtd)}</small>
                </div>
                <div class="contador pequeno">
                    <button type="button" data-menos="${i.chave}" aria-label="Diminuir">−</button>
                    <span>${i.qtd}</span>
                    <button type="button" data-mais="${i.chave}" aria-label="Aumentar">+</button>
                </div>
            </li>`).join("")
        : `<li class="vazio">Seu pedido está vazio.</li>`;

    atualizarTotais();
}

function recebimento() {
    return document.querySelector("input[name=recebimento]:checked").value;
}

function taxa() {
    return recebimento() === "entrega" ? Number(config.taxa_entrega) : 0;
}

function atualizarTotais() {
    el("resumo-subtotal").textContent = formatarPreco(subtotal());
    el("linha-taxa").hidden = recebimento() !== "entrega";
    el("resumo-taxa").textContent = Number(config.taxa_entrega) > 0 ? formatarPreco(config.taxa_entrega) : "A combinar";
    el("resumo-total").textContent = formatarPreco(subtotal() + taxa());
}

// ===== FINALIZAR =====
function dataMinima() {
    const d = new Date();
    d.setDate(d.getDate() + Number(config.dias_antecedencia));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function irParaDados() {
    const cliente = lerLocal("dv-cliente", {});
    ["nome", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "referencia"]
        .forEach((campo) => { if (cliente[campo] && !el(campo).value) el(campo).value = cliente[campo]; });

    const encomenda = temEncomenda();
    el("campo-data").hidden = !encomenda;
    el("data").min = dataMinima();
    el("dica-data").textContent = `As encomendas precisam de pelo menos ${config.dias_antecedencia} ${config.dias_antecedencia === 1 ? "dia" : "dias"} de antecedência.`;
    mostrarErro("");
    mostrarEtapa("dados");
}

function mostrarErro(texto) {
    el("erro").textContent = texto;
    el("erro").hidden = !texto;
}

async function enviarPedido(evento) {
    evento.preventDefault();
    mostrarErro("");

    const nome = el("nome").value.trim();
    const telefone = limparTelefone(el("telefone").value);
    const entrega = recebimento() === "entrega";

    if (!config.aberto) return mostrarErro("No momento não estamos recebendo pedidos.");
    if (nome.length < 2) return mostrarErro("Informe seu nome.");
    if (telefone.length < 10 || telefone.length > 11) return mostrarErro("Informe o WhatsApp com DDD, por exemplo (35) 99999-9999.");
    if (entrega && el("rua").value.trim().length < 3) return mostrarErro("Informe a rua.");
    if (entrega && !el("numero").value.trim()) return mostrarErro("Informe o número da casa.");
    if (entrega && el("bairro").value.trim().length < 2) return mostrarErro("Informe o bairro.");
    if (temEncomenda()) {
        if (!el("data").value) return mostrarErro("Escolha a data da encomenda.");
        if (el("data").value < dataMinima()) return mostrarErro(el("dica-data").textContent);
    }

    const dados = {};
    ["nome", "telefone", "cep", "rua", "numero", "complemento", "bairro", "cidade", "referencia"]
        .forEach((campo) => (dados[campo] = el(campo).value.trim()));
    salvarLocal("dv-cliente", dados);

    el("fazer-pedido").disabled = true;
    el("fazer-pedido").textContent = "Enviando...";

    const { data: pedido, error } = await db.rpc("dv_criar_pedido", {
        dados: {
            nome,
            telefone,
            recebimento: recebimento(),
            endereco: entrega ? {
                cep: dados.cep, rua: dados.rua, numero: dados.numero, complemento: dados.complemento,
                bairro: dados.bairro, cidade: dados.cidade, referencia: dados.referencia
            } : null,
            data: temEncomenda() ? el("data").value : null,
            pagamento: document.querySelector("input[name=pagamento]:checked").value,
            observacao: el("observacao").value.trim(),
            itens: carrinho.map((i) => ({ doce_id: i.doceId, opcao: i.opcao, qtd: i.qtd }))
        }
    });

    el("fazer-pedido").disabled = false;
    el("fazer-pedido").textContent = "Fazer pedido";

    if (error) {
        mostrarErro(error.message || "Não foi possível fazer o pedido. Tente de novo.");
        return;
    }

    el("numero-pedido").textContent = pedido.id;
    el("link-pedido").href = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(montarMensagem(dados, pedido))}`;
    mostrarEtapa("sucesso");

    carrinho = [];
    salvarLocal("dv-carrinho", carrinho);
    el("observacao").value = "";
    atualizarCarrinho();
}

function montarMensagem(dados, pedido) {
    const itens = itensDoCarrinho();
    const linhas = (tipo) => itens.filter((i) => i.doce.tipo === tipo)
        .map((i) => `- ${i.qtd}x ${i.nome}: ${formatarPreco(i.preco * i.qtd)}`);
    const prontos = linhas("pronta");
    const encomendas = linhas("encomenda");
    const entrega = recebimento() === "entrega";

    const partes = [`Olá! Fiz o pedido nº ${pedido.id} pelo site da *Confeitaria DV*`, ""];
    if (prontos.length) partes.push("*Pronta-entrega:*", ...prontos, "");
    if (encomendas.length) {
        const [ano, mes, dia] = el("data").value.split("-");
        partes.push(`*Encomenda para ${dia}/${mes}/${ano}:*`, ...encomendas, "");
    }
    partes.push(`*Subtotal:* ${formatarPreco(pedido.subtotal)}`);
    if (entrega) partes.push(`*Taxa de entrega:* ${Number(pedido.taxa) > 0 ? formatarPreco(pedido.taxa) : "a combinar"}`);
    partes.push(`*Total:* ${formatarPreco(pedido.total)}`, "");
    partes.push(`*Nome:* ${dados.nome}`, `*Telefone:* ${el("telefone").value.trim()}`);

    if (entrega) {
        const endereco = `${dados.rua}, ${dados.numero}${dados.complemento ? ` - ${dados.complemento}` : ""} - ${dados.bairro}${dados.cidade ? `, ${dados.cidade}` : ""}`;
        partes.push(`*Entrega em:* ${endereco}`);
        if (dados.referencia) partes.push(`*Referência:* ${dados.referencia}`);
    } else {
        partes.push("*Vou retirar*");
    }
    partes.push(`*Pagamento:* ${document.querySelector("input[name=pagamento]:checked").value}`);
    if (el("observacao").value.trim()) partes.push(`*Observação:* ${el("observacao").value.trim()}`);
    return partes.join("\n");
}

// ===== JANELAS =====
function abrir(id) {
    el("fundo").hidden = false;
    el(id).hidden = false;
    el("barra-carrinho").hidden = true;
}

function fechar() {
    el("fundo").hidden = true;
    el("modal-doce").hidden = true;
    el("gaveta").hidden = true;
    mostrarEtapa("carrinho");
    atualizarCarrinho();
}

function mostrarEtapa(etapa) {
    el("etapa-carrinho").hidden = etapa !== "carrinho";
    el("etapa-dados").hidden = etapa !== "dados";
    el("etapa-sucesso").hidden = etapa !== "sucesso";
    el("gaveta-titulo").textContent = { carrinho: "Seu pedido", dados: "Finalizar pedido", sucesso: "Pedido feito!" }[etapa];
}

// ===== EVENTOS =====
el("filtros").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-filtro]");
    if (!chip) return;
    filtro = chip.dataset.filtro ? Number(chip.dataset.filtro) : null;
    desenharFiltros();
    desenharDoces();
});

el("lista-doces").addEventListener("click", (e) => {
    const botao = e.target.closest("[data-doce]");
    if (botao) abrirDoce(Number(botao.dataset.doce));
});

el("lista-opcoes").addEventListener("change", atualizarModal);
el("menos").addEventListener("click", () => { quantidade = Math.max(1, quantidade - 1); atualizarModal(); });
el("mais").addEventListener("click", () => { quantidade = Math.min(99, quantidade + 1); atualizarModal(); });
el("adicionar").addEventListener("click", adicionarAoCarrinho);

el("barra-carrinho").addEventListener("click", () => abrir("gaveta"));
el("lista-carrinho").addEventListener("click", (e) => {
    const mais = e.target.closest("[data-mais]");
    const menos = e.target.closest("[data-menos]");
    if (mais) alterarQuantidade(mais.dataset.mais, 1);
    if (menos) alterarQuantidade(menos.dataset.menos, -1);
});
el("continuar").addEventListener("click", irParaDados);
el("voltar").addEventListener("click", () => mostrarEtapa("carrinho"));
el("etapa-dados").addEventListener("submit", enviarPedido);
el("link-pedido").addEventListener("click", () => setTimeout(fechar, 300));

document.querySelectorAll("[data-fechar]").forEach((b) => b.addEventListener("click", fechar));
el("fundo").addEventListener("click", fechar);
document.addEventListener("keydown", (e) => e.key === "Escape" && !el("fundo").hidden && fechar());

document.querySelectorAll("input[name=recebimento]").forEach((r) => r.addEventListener("change", () => {
    el("campos-endereco").hidden = recebimento() !== "entrega";
    atualizarTotais();
}));

function limparTelefone(texto) {
    let n = texto.replace(/\D/g, "");
    if (n.length > 11 && n.startsWith("55")) n = n.slice(2);
    if (n.length > 11 && n.startsWith("0")) n = n.slice(1);
    return n;
}

el("telefone").addEventListener("blur", () => {
    const n = limparTelefone(el("telefone").value);
    if (n.length === 11) el("telefone").value = `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}`;
    else if (n.length === 10) el("telefone").value = `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
});

el("cep").addEventListener("input", async (e) => {
    const cep = e.target.value.replace(/\D/g, "").slice(0, 8);
    e.target.value = cep.length > 5 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep;
    if (cep.length !== 8) return;
    el("cep-info").textContent = "Buscando...";
    try {
        const dados = await fetch(`https://viacep.com.br/ws/${cep}/json/`).then((r) => r.json());
        if (dados.erro) {
            el("cep-info").textContent = "CEP não encontrado, preencha à mão";
            return;
        }
        if (dados.logradouro) el("rua").value = dados.logradouro;
        if (dados.bairro) el("bairro").value = dados.bairro;
        el("cidade").value = `${dados.localidade}/${dados.uf}`;
        el("cep-info").textContent = "Endereço encontrado ✓";
        el("numero").focus();
    } catch {
        el("cep-info").textContent = "Não deu para buscar, preencha à mão";
    }
});

el("abrir-menu").addEventListener("click", () => {
    const aberto = el("menu").classList.toggle("aberto");
    el("abrir-menu").setAttribute("aria-expanded", aberto);
});
el("menu").addEventListener("click", (e) => {
    if (e.target.closest("a")) el("menu").classList.remove("aberto");
});

carregar();
