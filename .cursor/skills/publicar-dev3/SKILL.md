---
name: publicar-dev3
description: Publica a branch develop3 em main. Use quando o usuário pedir /publicar-dev3 ou o fluxo develop3 para main.
disable-model-invocation: true
---

# Publicar develop3 em main

Execute somente quando o usuário chamar esta skill.

## Travas
- Branch de trabalho: develop3. Se estiver em outra, pare e avise.
- Não use git add ., stash -u, git clean, reset --hard, push --force nem --no-verify.
- Não inclua .env, uploads, prisma/*.db, xlsx solto, exports/ ou tmp/.
- Se pull, merge ou push falhar, pare. Não resolva conflito sozinho.

## Fluxo
1. Confirme que está em develop3. Rode git status, git diff e git log.
2. git pull origin main
3. Adicione só os arquivos de código da entrega, com caminhos explícitos.
4. Se o usuário não passou a mensagem, redija uma no padrão do repositório e mostre os arquivos do commit.
5. git commit com HEREDOC
6. git push -u origin develop3
7. git checkout main && git pull origin main && git merge develop3 && git push origin main
8. git checkout develop3 && git pull origin main && git push origin develop3
9. Informe hash, branches e o que ficou de fora.
