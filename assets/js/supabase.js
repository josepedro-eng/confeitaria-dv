// Configuração do Supabase (mesmo projeto da barbearia; as tabelas da confeitaria começam com "dv_")
const SUPABASE_URL = "https://zfqnkbndgeokpmypufqf.supabase.co";
const SUPABASE_CHAVE = "sb_publishable_9J0F6Fif3vcV8lY2d0dxOQ_tng5D_3Q";

const db = supabase.createClient(SUPABASE_URL, SUPABASE_CHAVE);

function formatarPreco(valor) {
    return Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function escapar(texto) {
    const div = document.createElement("div");
    div.textContent = texto ?? "";
    return div.innerHTML;
}

function lerLocal(chave, padrao) {
    try {
        const valor = localStorage.getItem(chave);
        return valor ? JSON.parse(valor) : padrao;
    } catch {
        return padrao;
    }
}

function salvarLocal(chave, valor) {
    try {
        localStorage.setItem(chave, JSON.stringify(valor));
    } catch {
        // sem armazenamento: os dados duram só enquanto a página estiver aberta
    }
}

function aviso(texto) {
    const toast = document.getElementById("toast");
    toast.textContent = texto;
    toast.hidden = false;
    clearTimeout(aviso.timer);
    aviso.timer = setTimeout(() => (toast.hidden = true), 2400);
}
