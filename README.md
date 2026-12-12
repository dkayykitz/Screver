# Resposter - Atualização com Senha via ID de Vídeo e Firebase

## Arquivos incluídos no pacote
- `index.html`: Estrutura da tela de bloqueio e área das notas flutuantes.
- `style.css`: Estilo otimizado para tela mobile (APK Creator) e desktop.
- `firebase-config.js`: Credenciais do projeto `banco-de-dar` e ID do vídeo (`kYGu6tpyy-Q`).
- `app.js`: Lógica de extração automática do ID do YouTube, armazenamento local (`localStorage`) e sincronização com o Firebase Realtime Database.
- `firebase-rules.json`: Regras prontas para colar na aba **Regras (Rules)** do Firebase Realtime Database.

## Passo a passo para ativar
1. Abra o arquivo `firebase-config.js` e cole sua `apiKey` e `appId` reais do Console do Firebase.
2. No Console do Firebase > **Realtime Database** > aba **Regras**, cole o conteúdo de `firebase-rules.json` e clique em **Publicar**.
3. Para entrar no aplicativo, digite `kYGu6tpyy-Q` ou cole a URL completa (`https://youtu.be/kYGu6tpyy-Q`). O sistema extrai o ID automaticamente e salva o desbloqueio no aparelho.
4. Para trocar a senha remotamente no futuro sem recompilar o APK, basta alterar o valor do nó `config/videoPassword` direto no painel do Firebase.
