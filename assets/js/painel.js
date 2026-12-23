const $ = (id) => document.getElementById(id);

let categorias = [];
let doces = [];
let editandoId = null;
let fotoAtual = { url: null, caminho: null };
let pedidos = [];
let filtroPedidos = "abertos";
let canalPedidos = null;
const avisarIds = new Set();

// ===== LOGIN =====
async function iniciar() {
    const { data } = await db.auth.getSession();
    if (data.session) await entrar();
    else mostrarLogin();
}

function mostrarLogin(mensagem = "") {
    $("tela-login").hidden = false;
    $("tela-painel").hidden = true;
    $("usuario").hidden = true;
    $("login-erro").textContent = mensagem;
    $("login-erro").hidden = !mensagem;
}

async function entrar() {
    const { data: ehDona } = await db.rpc("dv_eh_dona");
    if (!ehDona) {
        await db.auth.signOut();
        mostrarLogin("Esta conta não tem acesso ao painel.");
        return;
    }
    $("tela-login").hidden = true;
    $("tela-painel").hidden = false;
    $("usuario").hidden = false;
    await carregarTudo();
    await carregarPedidos();
    ouvirPedidos();
}

$("form-login").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { error } = await db.auth.signInWithPassword({
        email: $("login-email").value.trim(),
        password: $("login-senha").value
    });
    if (error) return mostrarLogin("E-mail ou senha incorretos.");
    $("login-senha").value = "";
    await entrar();
});

$("sair").addEventListener("click", async () => {
    if (canalPedidos) db.removeChannel(canalPedidos);
    canalPedidos = null;
    await db.auth.signOut();
    mostrarLogin();
});

// ===== CARREGAR =====
async function carregarTudo() {
    const [resCat, resDoces, resConfig] = await Promise.all([
        db.from("dv_categorias").select("*").order("ordem").order("nome"),
        db.from("dv_doces").select("*").order("categoria_id").order("ordem").order("nome"),
        db.from("dv_config").select("*").eq("id", 1).single()
    ]);
    categorias = resCat.data || [];
    doces = resDoces.data || [];
    desenharCategorias();
    desenharDoces();
    preencherConfig(resConfig.data);
}

// ===== ABAS =====
document.querySelector(".abas").addEventListener("click", (e) => {
    const aba = e.target.closest("[data-aba]");
    if (!aba) return;
    document.querySelectorAll("[data-aba]").forEach((b) => b.classList.toggle("ativo", b === aba));
    ["pedidos", "doces", "categorias", "config"].forEach((nome) => ($(`aba-${nome}`).hidden = nome !== aba.dataset.aba));
});

// ===== PEDIDOS =====
const STATUS = {
    novo:       "Novo",
    confirmado: "Confirmado",
    preparando: "Em preparo",
    pronto:     "Pronto para retirar",
    saiu:       "Saiu para entrega",
    entregue:   "Entregue",
    recusado:   "Recusado"
};
const FINALIZADOS = ["entregue", "recusado"];

async function carregarPedidos() {
    const { data, error } = await db.from("dv_pedidos")
        .select("*, dv_itens_pedido(*)")
        .order("criado_em", { ascending: false })
        .limit(100);
    if (error) {
        $("lista-pedidos").innerHTML = `<p class="erro">Não foi possível carregar os pedidos.</p>`;
        return;
    }
    pedidos = data;
    desenharPedidos();
}

function ouvirPedidos() {
    if (canalPedidos) return;
    canalPedidos = db.channel("dv-pedidos")
        .on("postgres_changes", { event: "*", schema: "public", table: "dv_pedidos" }, (mudanca) => {
            if (mudanca.eventType === "INSERT") {
                aviso("Chegou um pedido novo!");
                tocarAviso();
            }
            carregarPedidos();
        })
        .subscribe();
    setInterval(carregarPedidos, 60000);
}

function tocarAviso() {
    try {
        const som = new AudioContext();
        const osc = som.createOscillator();
        osc.frequency.value = 880;
        osc.connect(som.destination);
        osc.start();
        osc.stop(som.currentTime + 0.25);
    } catch {
        // navegador sem som liberado
    }
}

function dataBR(texto) {
    const [ano, mes, dia] = texto.split("-");
    return `${dia}/${mes}/${ano}`;
}

function telefoneBR(numero) {
    const n = numero.replace(/^55(?=\d{10,11}$)/, "");
    return n.length === 11 ? `(${n.slice(0, 2)}) ${n.slice(2, 7)}-${n.slice(7)}` : `(${n.slice(0, 2)}) ${n.slice(2, 6)}-${n.slice(6)}`;
}

function mensagemCliente(p) {
    const n = `nº ${p.id}`;
    switch (p.status) {
        case "novo":
            return `Olá, ${p.nome}! Recebemos o seu pedido ${n} na Confeitaria DV.`;
        case "confirmado":
            return `Olá, ${p.nome}! Seu pedido ${n} na Confeitaria DV foi confirmado.`
                + (p.data_encomenda ? ` A encomenda fica pronta para o dia ${dataBR(p.data_encomenda)}.` : "")
                + ` Total: ${formatarPreco(p.total)}, pagamento em ${p.pagamento}.`;
        case "preparando":
            return `Olá, ${p.nome}! Seu pedido ${n} já está sendo preparado com muito carinho.`;
        case "pronto":
            return `Olá, ${p.nome}! Seu pedido ${n} está pronto e já pode ser retirado.`;
        case "saiu":
            return `Olá, ${p.nome}! Seu pedido ${n} saiu para entrega e logo chega até você.`;
        case "entregue":
            return `Pedido ${n} entregue. Obrigado pela preferência, ${p.nome}! Volte sempre.`;
        case "recusado":
            return `Olá, ${p.nome}! Infelizmente não vamos conseguir atender o seu pedido ${n} desta vez. Pedimos desculpas e esperamos te atender numa próxima!`;
    }
}

function linkCliente(p) {
    const numero = p.telefone.length <= 11 ? `55${p.telefone}` : p.telefone;
    return `https://wa.me/${numero}?text=${encodeURIComponent(mensagemCliente(p))}`;
}

function proximasAcoes(p) {
    switch (p.status) {
        case "novo":       return [["confirmado", "Confirmar pedido"], ["recusado", "Recusar"]];
        case "confirmado": return [["preparando", "Começar preparo"]];
        case "preparando": return p.recebimento === "entrega" ? [["saiu", "Saiu para entrega"]] : [["pronto", "Pronto para retirar"]];
        case "pronto":
        case "saiu":       return [["entregue", "Marcar como entregue"]];
        default:           return [];
    }
}

function desenharPedidos() {
    const novos = pedidos.filter((p) => p.status === "novo").length;
    $("contador-novos").textContent = novos;
    $("contador-novos").hidden = novos === 0;

    const lista = pedidos.filter((p) => (filtroPedidos === "finalizados") === FINALIZADOS.includes(p.status));
    if (!lista.length) {
        $("lista-pedidos").innerHTML = `<p class="dica">${filtroPedidos === "abertos" ? "Nenhum pedido em andamento." : "Nenhum pedido finalizado ainda."}</p>`;
        return;
    }

    $("lista-pedidos").innerHTML = lista.map((p) => {
        const quando = new Date(p.criado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
        const e = p.endereco;
        const endereco = e
            ? escapar(`${e.rua}, ${e.numero}${e.complemento ? ` - ${e.complemento}` : ""} - ${e.bairro}${e.cidade ? `, ${e.cidade}` : ""}`)
              + (e.referencia ? `<br><small>Referência: ${escapar(e.referencia)}</small>` : "")
            : "";
        const itens = p.dv_itens_pedido.map((i) =>
            `<li><span>${i.quantidade}x ${escapar(i.nome)}${i.tipo === "encomenda" ? " <em>(encomenda)</em>" : ""}</span><span>${formatarPreco(i.preco * i.quantidade)}</span></li>`
        ).join("");
        const acoes = proximasAcoes(p).map(([status, texto]) =>
            `<button type="button" class="botao-pequeno ${status === "recusado" ? "perigo" : "principal"}" data-pedido="${p.id}" data-status="${status}">${texto}</button>`
        ).join("");

        return `
        <article class="pedido status-${p.status}">
            <header>
                <div>
                    <strong>Pedido nº ${p.id}</strong>
                    <small>${quando}</small>
                </div>
                <span class="status">${STATUS[p.status]}</span>
            </header>
            <div class="pedido-cliente">
                <p><strong>${escapar(p.nome)}</strong> · ${telefoneBR(p.telefone)}</p>
                <p>${p.recebimento === "entrega" ? `<strong>Entrega:</strong> ${endereco}` : "<strong>Vai retirar</strong>"}</p>
                ${p.data_encomenda ? `<p class="data-encomenda">Encomenda para ${dataBR(p.data_encomenda)}</p>` : ""}
            </div>
            <ul class="pedido-itens">${itens}</ul>
            <div class="pedido-total">
                ${p.recebimento === "entrega" ? `<span>Taxa: ${Number(p.taxa) > 0 ? formatarPreco(p.taxa) : "a combinar"}</span>` : ""}
                <span>Pagamento: ${escapar(p.pagamento)}</span>
                <strong>Total: ${formatarPreco(p.total)}</strong>
            </div>
            ${p.observacao ? `<p class="pedido-obs">Obs.: ${escapar(p.observacao)}</p>` : ""}
            <div class="pedido-acoes">
                ${acoes}
                <a href="${linkCliente(p)}" target="_blank" rel="noopener" data-avisado="${p.id}" class="botao-whats ${avisarIds.has(p.id) ? "piscar" : ""}">Avisar cliente no WhatsApp</a>
            </div>
        </article>`;
    }).join("");
}

$("aba-pedidos").addEventListener("click", async (e) => {
    const filtro = e.target.closest("[data-filtro-pedido]");
    if (filtro) {
        filtroPedidos = filtro.dataset.filtroPedido;
        document.querySelectorAll("[data-filtro-pedido]").forEach((b) => b.classList.toggle("ativo", b === filtro));
        desenharPedidos();
        return;
    }

    const avisado = e.target.closest("[data-avisado]");
    if (avisado) {
        avisarIds.delete(Number(avisado.dataset.avisado));
        avisado.classList.remove("piscar");
        return;
    }

    const botao = e.target.closest("[data-status]");
    if (!botao) return;

    if (botao.dataset.status === "recusado" && botao.dataset.confirmar !== "sim") {
        botao.dataset.confirmar = "sim";
        botao.textContent = "Confirmar recusa?";
        setTimeout(() => { botao.dataset.confirmar = ""; botao.textContent = "Recusar"; }, 3000);
        return;
    }

    botao.disabled = true;
    const id = Number(botao.dataset.pedido);
    const { error } = await db.from("dv_pedidos").update({ status: botao.dataset.status }).eq("id", id);
    if (error) {
        botao.disabled = false;
        return aviso("Não foi possível mudar o status.");
    }
    const pedido = pedidos.find((p) => p.id === id);
    pedido.status = botao.dataset.status;
    avisarIds.add(id);
    desenharPedidos();
    aviso("Status atualizado! Agora avise o cliente no WhatsApp.");
});

// ===== DOCES =====
function desenharDoces() {
    $("doce-categoria").innerHTML = categorias.map((c) => `<option value="${c.id}">${escapar(c.nome)}</option>`).join("");

    if (!doces.length) {
        $("tabela-doces").innerHTML = `<p class="dica">Nenhum doce cadastrado ainda.</p>`;
        return;
    }
    $("tabela-doces").innerHTML = doces.map((d) => {
        const categoria = categorias.find((c) => c.id === d.categoria_id)?.nome || "";
        const preco = d.opcoes.length
            ? `a partir de ${formatarPreco(Math.min(...d.opcoes.map((o) => Number(o.preco))))}`
            : formatarPreco(d.preco);
        return `
        <div class="linha-doce ${d.disponivel ? "" : "inativo"}">
            ${d.foto_url ? `<img src="${escapar(d.foto_url)}" alt="">` : `<div class="sem-foto">🧁</div>`}
            <div>
                <strong>${escapar(d.nome)}</strong>${d.destaque ? " ⭐" : ""}
                <small>${escapar(categoria)} · ${d.tipo === "encomenda" ? "Encomenda" : "Pronta-entrega"} · ${preco}</small>
            </div>
            <div class="acoes">
                <button type="button" class="botao-pequeno" data-alternar="${d.id}">${d.disponivel ? "Marcar esgotado" : "Disponibilizar"}</button>
                <button type="button" class="botao-pequeno" data-editar="${d.id}">Editar</button>
                <button type="button" class="botao-pequeno perigo" data-excluir="${d.id}">Excluir</button>
            </div>
        </div>`;
    }).join("");
}

function linhaOpcao(nome = "", preco = "") {
    const div = document.createElement("div");
    div.className = "opcao-linha";
    div.innerHTML = `
        <input type="text" class="opcao-nome" maxlength="40" placeholder="Ex.: Médio (20 fatias)" value="${escapar(nome)}">
        <input type="number" class="opcao-preco" min="0.01" step="0.01" placeholder="R$" value="${preco}">
        <button type="button" class="botao-pequeno perigo" aria-label="Remover opção">✕</button>`;
    div.querySelector("button").addEventListener("click", () => div.remove());
    $("lista-opcoes-form").appendChild(div);
}

$("add-opcao").addEventListener("click", () => linhaOpcao());

function limparFormDoce() {
    editandoId = null;
    fotoAtual = { url: null, caminho: null };
    $("form-doce").reset();
    $("lista-opcoes-form").innerHTML = "";
    $("previa").hidden = true;
    $("doce-erro").hidden = true;
    $("titulo-form-doce").textContent = "Novo doce";
    $("cancelar-doce").hidden = true;
}

function editarDoce(id) {
    const d = doces.find((x) => x.id === id);
    limparFormDoce();
    editandoId = id;
    fotoAtual = { url: d.foto_url, caminho: d.foto_caminho };
    $("doce-nome").value = d.nome;
    $("doce-categoria").value = d.categoria_id;
    $("doce-descricao").value = d.descricao || "";
    $("doce-tipo").value = d.tipo;
    $("doce-preco").value = d.preco;
    $("doce-disponivel").checked = d.disponivel;
    $("doce-destaque").checked = d.destaque;
    if (!d.foto_caminho && d.foto_url) $("doce-foto-url").value = d.foto_url;
    d.opcoes.forEach((o) => linhaOpcao(o.nome, o.preco));
    if (d.foto_url) { $("previa").src = d.foto_url; $("previa").hidden = false; }
    $("titulo-form-doce").textContent = `Editando: ${d.nome}`;
    $("cancelar-doce").hidden = false;
    $("form-doce").scrollIntoView({ behavior: "smooth" });
}

$("cancelar-doce").addEventListener("click", limparFormDoce);

$("doce-foto").addEventListener("change", () => {
    const arquivo = $("doce-foto").files[0];
    if (!arquivo) return;
    $("previa").src = URL.createObjectURL(arquivo);
    $("previa").hidden = false;
});

function erroDoce(texto) {
    $("doce-erro").textContent = texto;
    $("doce-erro").hidden = false;
}

async function enviarFoto(arquivo) {
    if (arquivo.size > 5 * 1024 * 1024) throw new Error("A foto precisa ter até 5 MB.");
    const extensao = (arquivo.name.split(".").pop() || "jpg").toLowerCase();
    const caminho = `doces/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extensao}`;
    const { error } = await db.storage.from("confeitaria").upload(caminho, arquivo, { contentType: arquivo.type });
    if (error) throw new Error("Não foi possível enviar a foto.");
    const { data } = db.storage.from("confeitaria").getPublicUrl(caminho);
    return { url: data.publicUrl, caminho };
}

$("form-doce").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("doce-erro").hidden = true;

    const nome = $("doce-nome").value.trim();
    const preco = Number($("doce-preco").value);
    const opcoes = [...document.querySelectorAll(".opcao-linha")]
        .map((linha) => ({ nome: linha.querySelector(".opcao-nome").value.trim(), preco: Number(linha.querySelector(".opcao-preco").value) }))
        .filter((o) => o.nome || o.preco);

    if (!nome) return erroDoce("Informe o nome do doce.");
    if (!categorias.length) return erroDoce("Crie uma categoria primeiro.");
    if (!(preco > 0)) return erroDoce("Informe um preço válido.");
    if (opcoes.some((o) => !o.nome || !(o.preco > 0))) return erroDoce("Cada opção precisa de nome e preço.");

    $("salvar-doce").disabled = true;
    try {
        let foto = { ...fotoAtual };
        const arquivo = $("doce-foto").files[0];
        const link = $("doce-foto-url").value.trim();
        if (arquivo) foto = await enviarFoto(arquivo);
        else if (link) foto = { url: link, caminho: null };
        else if (!fotoAtual.caminho) foto = { url: null, caminho: null };

        const dados = {
            nome,
            categoria_id: Number($("doce-categoria").value),
            descricao: $("doce-descricao").value.trim() || null,
            tipo: $("doce-tipo").value,
            preco,
            opcoes,
            foto_url: foto.url,
            foto_caminho: foto.caminho,
            disponivel: $("doce-disponivel").checked,
            destaque: $("doce-destaque").checked
        };

        const { error } = editandoId
            ? await db.from("dv_doces").update(dados).eq("id", editandoId)
            : await db.from("dv_doces").insert(dados);
        if (error) throw new Error("Não foi possível salvar o doce.");

        if (fotoAtual.caminho && fotoAtual.caminho !== foto.caminho) {
            await db.storage.from("confeitaria").remove([fotoAtual.caminho]);
        }

        aviso(editandoId ? "Doce atualizado!" : "Doce cadastrado!");
        limparFormDoce();
        await carregarTudo();
    } catch (erro) {
        erroDoce(erro.message);
    } finally {
        $("salvar-doce").disabled = false;
    }
});

$("tabela-doces").addEventListener("click", async (e) => {
    const editar = e.target.closest("[data-editar]");
    const alternar = e.target.closest("[data-alternar]");
    const excluir = e.target.closest("[data-excluir]");

    if (editar) editarDoce(Number(editar.dataset.editar));

    if (alternar) {
        const d = doces.find((x) => x.id === Number(alternar.dataset.alternar));
        await db.from("dv_doces").update({ disponivel: !d.disponivel }).eq("id", d.id);
        await carregarTudo();
    }

    if (excluir) {
        const id = Number(excluir.dataset.excluir);
        if (excluir.dataset.confirmar !== "sim") {
            excluir.dataset.confirmar = "sim";
            excluir.textContent = "Confirmar?";
            setTimeout(() => { excluir.dataset.confirmar = ""; excluir.textContent = "Excluir"; }, 3000);
            return;
        }
        const d = doces.find((x) => x.id === id);
        const { error } = await db.from("dv_doces").delete().eq("id", id);
        if (error) return aviso("Não foi possível excluir.");
        if (d.foto_caminho) await db.storage.from("confeitaria").remove([d.foto_caminho]);
        if (editandoId === id) limparFormDoce();
        aviso("Doce excluído.");
        await carregarTudo();
    }
});

// ===== CATEGORIAS =====
function desenharCategorias() {
    $("tabela-categorias").innerHTML = categorias.map((c) => {
        const qtd = doces.filter((d) => d.categoria_id === c.id).length;
        return `
        <div class="linha-doce" style="grid-template-columns:1fr auto">
            <div><strong>${escapar(c.nome)}</strong><small>${qtd} ${qtd === 1 ? "doce" : "doces"}</small></div>
            <div class="acoes">
                <button type="button" class="botao-pequeno" data-renomear="${c.id}">Renomear</button>
                <button type="button" class="botao-pequeno perigo" data-apagar="${c.id}" ${qtd ? "disabled title='Tire os doces desta categoria antes'" : ""}>Excluir</button>
            </div>
        </div>`;
    }).join("") || `<p class="dica">Nenhuma categoria ainda.</p>`;
}

$("form-categoria").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = $("categoria-nome").value.trim();
    if (!nome) return;
    const { error } = await db.from("dv_categorias").insert({ nome, ordem: categorias.length + 1 });
    if (error) return aviso("Não foi possível criar a categoria.");
    $("categoria-nome").value = "";
    aviso("Categoria criada!");
    await carregarTudo();
});

$("tabela-categorias").addEventListener("click", async (e) => {
    const renomear = e.target.closest("[data-renomear]");
    const apagar = e.target.closest("[data-apagar]");

    if (renomear) {
        const id = Number(renomear.dataset.renomear);
        const linha = renomear.closest(".linha-doce");
        const atual = categorias.find((c) => c.id === id).nome;
        linha.innerHTML = `
            <input type="text" class="formulario" maxlength="40" value="${escapar(atual)}" style="padding:8px;border:2px solid var(--borda);border-radius:10px">
            <div class="acoes"><button type="button" class="botao-pequeno" data-salvar-nome="${id}">Salvar</button></div>`;
        linha.querySelector("input").focus();
    }

    const salvar = e.target.closest("[data-salvar-nome]");
    if (salvar) {
        const nome = salvar.closest(".linha-doce").querySelector("input").value.trim();
        if (nome) await db.from("dv_categorias").update({ nome }).eq("id", Number(salvar.dataset.salvarNome));
        await carregarTudo();
    }

    if (apagar) {
        const { error } = await db.from("dv_categorias").delete().eq("id", Number(apagar.dataset.apagar));
        aviso(error ? "Não foi possível excluir." : "Categoria excluída.");
        await carregarTudo();
    }
});

// ===== CONFIGURAÇÕES =====
function preencherConfig(cfg) {
    if (!cfg) return;
    $("cfg-aberto").checked = cfg.aberto;
    $("cfg-whatsapp").value = cfg.whatsapp;
    $("cfg-instagram").value = cfg.instagram;
    $("cfg-taxa").value = cfg.taxa_entrega;
    $("cfg-dias").value = cfg.dias_antecedencia;
}

$("form-config").addEventListener("submit", async (e) => {
    e.preventDefault();
    const whatsapp = $("cfg-whatsapp").value.replace(/\D/g, "");
    if (whatsapp.length < 12) return aviso("Coloque o WhatsApp com 55 + DDD + número.");
    const { error } = await db.from("dv_config").update({
        aberto: $("cfg-aberto").checked,
        whatsapp,
        instagram: $("cfg-instagram").value.trim().replace("@", ""),
        taxa_entrega: Number($("cfg-taxa").value) || 0,
        dias_antecedencia: Math.min(30, Math.max(0, parseInt($("cfg-dias").value, 10) || 0))
    }).eq("id", 1);
    aviso(error ? "Não foi possível salvar." : "Configurações salvas!");
});

iniciar();
