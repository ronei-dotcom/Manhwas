# Manhwas: avisa quando sai capítulo novo

App de tela única, instalável no celular como o Folio. Ele usa o mesmo projeto Supabase do Folio, com uma tabela própria (`manhwas`). Um robô dentro do Supabase abre a página de cada obra na Blitztoons a cada 2 horas e grava o último capítulo. Quando tem capítulo que você ainda não leu, o card sobe para "Novos" com o selo NOVO.

## 1. Preparar o Supabase (uma vez)

1. Entre no Supabase, no **mesmo projeto do Folio**.
2. Abra **SQL Editor > New query**, cole todo o arquivo `supabase-setup.sql` e clique em **Run**.
   - Isso cria a tabela, o robô, o agendamento a cada 2 horas e já coloca os seus 12 manhwas com o capítulo em que você parou.
   - Pode rodar de novo sem problema, porque não duplica nada.
3. Se aparecer erro dizendo que a extensão `http` ou `pg_cron` não existe, ative as duas em **Database > Extensions** e rode o arquivo de novo.

O `config.js` já vem com os dados do Folio, então não precisa mexer.

## 2. Publicar no GitHub Pages

1. Crie um repositório novo no GitHub, por exemplo `Manhwas`.
2. Envie todos os arquivos desta pasta para a raiz do repositório (**Add file > Upload files**).
3. Vá em **Settings > Pages**, escolha **Deploy from a branch**, branch **main**, pasta **/ (root)** e salve.
4. Em um ou dois minutos o app abre em `https://ronei-dotcom.github.io/Manhwas/`.
5. No celular, abra o endereço e use **Adicionar à tela inicial**.

## Como usar

- **Novos:** o card mostra o capítulo novo. **Ler capítulo** abre direto o próximo capítulo na Blitztoons.
- **Marcar como lido:** quando falta só um capítulo, marca como em dia. Quando falta mais de um (ex.: Deus da Batalha), o botão vira "Li o cap. 103" e avança um por vez.
- **Desfazer:** depois de marcar, aparece "Desfazer" por alguns segundos.
- **Tocar no card** abre a edição: corrigir o capítulo em que parou, verificar só aquele, abrir a obra ou remover da lista.
- **Botão de atualizar (canto de cima):** verifica todos na hora. O app também verifica sozinho ao abrir, se a última verificação tiver mais de 90 minutos.
- **Adicionar:** cole o link da obra ou de um capítulo da Blitztoons (`/obra/...` ou `/ler/.../230`). O nome, a capa e o último capítulo vêm sozinhos. Se colar link de capítulo, ele já entende que você parou naquele número.
- **Outros sites:** também dá para adicionar, mas ficam como **Manual**. Você atualiza o último capítulo na mão, tocando no card.

## Pontos de atenção

- **Se a Blitztoons bloquear o robô** (como a Asura faz), o card mostra "Última verificação falhou". Tocando nele aparece o motivo (ex.: "site respondeu 403"). Nesse caso, me chama que eu troco o robô para outro método.
- **Numeração:** o app considera "novo" qualquer capítulo com número maior que o seu, inclusive capítulos extras como 157.5.
- **Sem login:** igual ao Folio, quem tiver o endereço e a chave do `config.js` consegue mexer na lista. Para uma lista de manhwas, o risco é baixo.
- Se depois de uma atualização o celular continuar mostrando a versão antiga, feche e abra o app duas vezes.
