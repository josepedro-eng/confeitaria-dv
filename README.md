# Confeitaria DV

Site da Confeitaria DV: cardápio de bolos, mousses, palha italiana e docinhos, com pedido enviado pelo WhatsApp.

- **index.html**: site para os clientes (cardápio, carrinho, pronta-entrega ou encomenda, entrega ou retirada).
- **painel.html**: painel da dona, para cadastrar doces, fotos, preços e configurações.

## Tecnologias
HTML, CSS, JavaScript e Supabase (banco de dados, login e fotos). Hospedado no GitHub Pages.

## Como rodar
1. Rode `banco/banco-supabase.sql` no SQL Editor do Supabase.
2. Crie o usuário da dona em Authentication > Users.
3. Libere o acesso dela ao painel:
   ```sql
   insert into dv_admins (user_id)
   select id from auth.users where email = 'EMAIL_DELA';
   ```
4. Abra o `index.html` com o Live Server.

Desenvolvido por JPS.
