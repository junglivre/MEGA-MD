# Changelog

Todas as mudanças relevantes do MEGA-MD são registradas neste arquivo. O formato segue, de forma simplificada, o Keep a Changelog.

## [Unreleased]

### Added

- Contexto operacional para agentes em `AGENTS.md`.
- `.vo`/`.viewonce` agora também recupera **texto** de visualização única (o novo recurso do WhatsApp), não só foto/vídeo/áudio; funciona em qualquer tipo de dispositivo, inclusive desktop, porque o texto já vem inteiro na mensagem.
- Recusa automática de convite de grupo recebido no PV do bot (card nativo ou link `chat.whatsapp.com`), com mensagem fixa e configurável (`GROUP_INVITE_GUARD`, `GROUP_INVITE_GUARD_MESSAGE`); não entra no grupo nem chama a API pra isso.
- Scrobbling: `.listenbrainz`/`.lb`, `.setlistenbrainz`/`.lbset`, `.unsetlistenbrainz`/`.lbunset` (sem API key, capa resolvida via MusicBrainz → Deezer → iTunes Search (Apple Music) → thumbnail do YouTube) e `.statsfm`/`.sf`, `.setstatsfm`/`.sfset`, `.unsetstatsfm`/`.sfunset` (sem API key, capa real e contagem exata de reproduções). `.sftop`/`.topsf` lista o top 10 de faixas/artistas/álbuns/gêneros, por período. Portados do bot irmão PyMouse (Telegram).
- Documentação local sanitizada do ambiente em `.env.md`, ignorada pelo Git e sem valores secretos.
- Comandos de imagem `jooj`, `ojjo`, `ascii` e `triggered`, inspirados nos efeitos do LorittaBot e implementados localmente com Sharp.
- Pipeline compartilhado para baixar fotos e figurinhas estáticas, limitar entradas e gerar efeitos sem APIs externas.
- Comandos locais `tobecontinued` e `perdao`, com processamento e composição sem serviço externo.
- Comandos locais `sam` e `contentawarescale`, com selo vetorial e seam carving executado no próprio bot.
- Comandos locais `gay`, `perfeito` e `petpet`, com filtro arco-íris sutil, composição estática e animação geradas sem APIs externas.
- Comandos locais `morrepraga`, `susto` e `ripvida`, usando templates do Loritta e composição local de uma imagem.
- Comandos locais `ednaldotv`, `bolsonaro` e `studiopolistv`, com substituição local das telas dos templates.
- Comandos locais `bolsonaro2`, `ata` e `riptv`, com encaixes recortados para telas em perspectiva.
- Comando local `mitojoga`, que encaixa uma foto no monitor inclinado do template Mito Joga.
- Comandos locais `deus`, `bobfire` e `bolsoframe`, com composição de uma foto em templates clássicos.
- Comandos locais `passingpaper`, `briggscover` e `buckshirt`, com recortes locais e repetição da estampa quando necessário.
- Comandos locais `pepedream`, `romerobritto` e `quadro`, preservando personagens e objetos sobrepostos aos encaixes.
- Toggle `chatbot command-replies` para controlar respostas do chatbot quando alguém responde ao resultado de um comando.
- Comando `.s2vid` para converter figurinhas animadas em vídeo; aliases: `svideo`, `stovid`, `tovid`.
- Comando unificado `dlcookies` (owner) pra gerenciar cookies de download via WhatsApp — `.dlcookies <youtube|tiktok|twitter> set [rótulo]/status/remove <rótulo>/clear`. Múltiplos perfis rotulados por site, revezados (round-robin) a cada download.
- Alerta automático ao owner no WhatsApp quando um cookie (YouTube/TikTok/Twitter) expira/é revogado, mencionando site e rótulo, com cooldown de 6h por perfil.
- `DEVICE_TYPE` (`desktop`/`mobile`) e `WHATSAPP_TYPE` (`normal`/`business`) definem como o bot se vincula. Como celular Android (`mobile`), o bot recebe mídia de visualização única com a chave de download; contas Business vinculam como Android Business.
- `.viewonce` ganhou os aliases `.vo`, `.obtainvo`, `.visunica` e `.visuunica` e passou a reenviar foto, vídeo ou áudio de visualização única como mídia normal, nos bytes originais. Disponível só com `DEVICE_TYPE=mobile`.
- `.sticker` voltou a criar figurinha de mídia de visualização única com `DEVICE_TYPE=mobile`, usando a mensagem original guardada no histórico.
- Mídias de visualização única recebidas ficam guardadas por 7 dias (só a chave de download), independente do limite de 70 mensagens por chat. Depois disso `.vo` e `.sticker` respondem que a mídia expirou.
- Figurinhas com som: `.sticker` em vídeo com áudio gera figurinha com som (áudio Opus dos mesmos 6 s da animação); respondendo a uma figurinha com som, mantém o áudio. `-sa`, `-semaudio`, `-na` e `-noaudio` geram sem som. O bot também passou a receber figurinhas com som em vez de mensagem vazia (`lib/protoExtensions.js` ensina ao Baileys os campos novos do protocolo).
- Comando `.som` (aliases `.figsom`, `.addsom`): adiciona áudio a imagem, figurinha, GIF ou vídeo em dois passos (responde a mídia com `.som` e manda o áudio, ou o contrário). `.som 5` começa o áudio no segundo 5. Até 60 s de áudio.

### Changed

- O menu completo de `.help`/`.menu` some após o próximo comando na mesma conversa. `HELP_AUTO_DELETE=false` mantém o menu no chat.
- O dono do bot pode configurar `.chatbot` em grupos mesmo quando nem ele nem o bot são administradores. As permissões dos outros membros não mudaram.
- O histórico SQLite grava os lotes recebidos em uma transação, sem comprimir mensagens pequenas. Mantém o limite de 70 mensagens por chat e lê o histórico já salvo.
- Baileys 7.2.4 sem mudança no formato da sessão. `.meme` e `.shayari` agora mostram os próximos comandos em texto, no lugar dos botões legados.
- Conversores de mídia e utilitários chamam os programas diretamente. `.update` aplica apenas avanços compatíveis no Git, preserva arquivos locais e não reinicia os outros serviços do PM2.
- `.lb`, `.sf` e `.lastfm` usam o novo card inspirado no PyMouse, com capa panorâmica, fundo com desfoque progressivo e avatar com a inicial do usuário.
- Removida a flag `--mobile` do `index.js`; ela só abortava o pareamento por código, porque a API mobile do Baileys não existe mais.
- `@whiskeysockets/baileys` atualizado de `^7.0.0-rc14` para `^7.2.2`. A versão antiga estava exposta a uma falha de segurança alta no handshake Noise (certificado não assinado pelo WhatsApp era aceito, corrigido no `7.0.2`). Os dois hacks de proto (`lib/protoExtensions.js`, figurinha com som) e de dispositivo (`lib/deviceProfile.js`, Android Business) continuam passando nos próprios self-checks de inicialização, sem precisar de mudança.
- `.tagall`/`.everyone`: o dono pode marcar todos mesmo quando o bot não é admin do grupo. Outros membros continuam exigindo o bot admin. Novo sinal de plugin `ownerBypassesBotAdmin`.
- `.sticker`: `-s`, `-f`, `-stretch`, `-esticado` e `-full` esticam para 512×512 sem cortar (imagem, vídeo e GIF); sem flag a figurinha mantém a proporção original. Novos atalhos de argumento: `-c` (`-crop`), `-r` (`-rounded`/`-circle`) e `-p` (`-custom`). `-custom pacote` (sem `|`) troca o pacote e remove o autor. Removidos os aliases de comando `crop`, `stickercrop`, `scrop`, `sticker2`, `stik2`, `s2`, `wm`, `rename`, `renomear`, `take` e `steal`.
- Comando `invert` passou a processar fotos e figurinhas estáticas localmente com Sharp, sem arquivos temporários nem API externa.
- Comando `tobecontinued` passou a usar o overlay transparente fornecido para o meme, mantendo o processamento sépia local.
- Overlay do `tobecontinued` reduzido e aproximado do canto inferior direito.
- Comandos locais de imagem passaram a aceitar a foto de perfil da primeira pessoa mencionada, com orientação neutra quando nenhuma imagem está disponível.
- Comando `sam` passou a usar o overlay transparente fornecido no lugar do selo vetorial gerado.
- Comando `petpet` passou a usar os cinco quadros do GIF transparente fornecido no lugar da mão vetorial gerada.
- Filtro do comando `gay` ficou mais visível, aumentando a opacidade da bandeira de 14% para 22%.
- Telas de `ednaldotv`, `bolsonaro` e `studiopolistv` passaram a esticar a imagem sem recorte; o encaixe inferior do `bolsonaro` também foi reduzido em 4 px.
- Figurinhas animadas passaram a usar o modo normal com preenchimento transparente por padrão, evitando o formato `full` incompatível com alguns GIFs.
- O alias `bot` deixou de acionar o status `alive` sem prefixo, evitando respostas automáticas em conversas iniciadas com essa palavra.
- Comandos `ban` e `unban` passaram a ser exclusivos do proprietário; `unban` agora aceita diretamente o LID salvo no banco, inclusive no privado, e `ban` esclarece a diferença para `kick`.
- `.play`, `.song` e `.video` passaram a baixar com `yt-dlp` local em vez da API de terceiros `api.qasimdev.dpdns.org`.
- `.spotify` passou a buscar metadata na página de embed pública do Spotify e baixar o equivalente do YouTube via `yt-dlp`, em vez da API de terceiros `api.qasimdev.dpdns.org`.
- `.tiktok` e `.twitter` passaram a baixar com `yt-dlp` local em vez das APIs de terceiros `discardapi.onrender.com`/`discardapi.dpdns.org`; `.twitter` agora só baixa vídeo (tweets só-com-imagem não são suportados).
- `.terabox` descontinuado: sem extractor no yt-dlp e todo resolver da comunidade exige cookie de conta Terabox separado mais scraping frágil. Comando virou stub (`hidden: true`, fora do `.menu`) que avisa que foi descontinuado.
- Toda string de tradução passou a injetar `{botName}` automaticamente (`lib/i18n.js`), e textos que citavam "MEGA-MD" fixo (rodapés de download, títulos de uptime/pareamento/clone, bio automática, metadata de figurinha do `.attp`) agora usam o nome configurado em `BOT_NAME`.
- `.video` e `.song` passaram a mostrar título, canal e data de publicação (e o link, sem embed) antes/depois do download, buscados via `yt-dlp --skip-download`; antes `.video` mostrava a própria URL como "título" quando o link era colado direto (sem passar pela busca).
- Mensagens de erro de download (`play`/`song`/`video`/`spotify`/`tiktok`/`twitter`) passaram a ser sanitizadas e traduzidas em vez de mostrar o texto cru do yt-dlp (links de wiki, flags de CLI em inglês); ver `sanitizeYtDlpError`/`formatYtDlpError` em `lib/ytdlpCore.js`.
- `play`/`video`/`spotify`/`tiktok` passaram a apagar pra todos a mensagem de status ("buscando"/"baixando"/"encontrado") assim que a mídia final é entregue com sucesso, deixando o chat limpo. `.song` mantém a mensagem com a thumbnail/título: como `AudioMessage` não tem campo de legenda, ela é a única informação visível sobre a música depois do áudio chegar.
- `.video` passou a forçar `avc1`/`mp4a` (H.264 + AAC) no seletor de formato do yt-dlp em vez de deixar escolher "o melhor" bitrate — isso vinha saindo como AV1/Opus em muitos vídeos, que toca no PC/VLC mas não no player mobile do WhatsApp. Teto de 1080p/150MB por padrão, descendo qualidade automaticamente (`VIDEO_QUALITY_TIERS`) se o arquivo real passar do limite. Aceita qualidade manual: `.video <link|busca> 720`.
- `.video -custom <link>` pergunta a qualidade numa mensagem separada antes de baixar, listando as alturas `avc1` realmente disponíveis naquele vídeo (não um tier estático); responde com o número da opção ou a altura. Timeout de 3 minutos.
- `.song` ganhou o alias `musica`.
- `.play`/`.song`/`.video`: texto de status deixou de prometer "até 30s" (tempo real varia com duração do vídeo, cookie e rede) e virou "pode demorar um pouco".
- `.instagram`, `.igs` e `.igsc` deixaram o `ruhend-scraper` (dependência removida; a API dele, `api.videodropper.app`, deixou de existir) e passaram a usar `lib/instagramDownload.js`: `gallery-dl` baixa fotos, vídeos e carrosséis na mesma máquina, com fallback de vídeo único via `yt-dlp`. Links `/reels/` e `/<usuário>/p/` passaram a ser aceitos. Cookie opcional em `INSTAGRAM_COOKIES_FILE`.
- `yt-dlp` atualizado para 2026.10.26 (com `yt-dlp-ejs` 0.8.0) e `gallery-dl` 1.32.19 instalado na produção.
- `.instagram`, `.igs` e `.igsc` passaram a resolver posts pelo serviço público OGInstagram (`oginstagram.com`) em vez de `gallery-dl`/`yt-dlp`, que caíam no login do Instagram a partir do IP do servidor. Fotos, vídeos e carrosséis mistos voltam a funcionar sem cookies; `INSTAGRAM_COOKIES_FILE` foi removido.
- `.twitter` passou a usar a API pública do FxTwitter (`api.fxtwitter.com`) em vez do `yt-dlp` e agora baixa fotos e GIFs além de vídeo, escolhendo o maior MP4 que cabe em ~100 MB. Links `fixupx.com`/`fxtwitter.com`/`vxtwitter.com` também são aceitos. Twitter saiu do `.dlcookies` e `TWITTER_COOKIES_FILE` foi removido.

### Fixed

- `.listenbrainz`/`.lb` caíam no thumbnail do YouTube com frequência: o `artist_name` do ListenBrainz costuma vir como a linha de crédito inteira do YouTube Music ("Supernova Ent, Veigh, Nanda e Ghard"), que não bate com nenhum catálogo. Capa de imagem reescrita ponta a ponta, portada das atualizações do bot irmão PyMouse: busca simples (não mais filtro exato) validada no título e no artista, iTunes como segunda opção, e um "sound match" novo (tira marca de versão do título, busca um artista por vez) pros casos em que nem a busca simples acha nada.
- `.lastfm`/`.setlastfm` avisam que o módulo foi desativado (em vez da mensagem genérica de "não configurado") quando o Last.fm exige plano Pro: desde 1º de dezembro de 2026 toda chamada de API falha com "Pro Required", mesmo com uma chave antiga configurada. Aponta para `.lb`/`.sf` no lugar.
- `.warn` deixa de aceitar o próprio bot como alvo. Antes qualquer pessoa marcava o bot, e na 3ª advertência ele tentava se remover do grupo sozinho.
- Figurinha animada em vídeo pesado cortava a animação (e o áudio junto) de 6 s para 3 s para caber no limite de tamanho do WhatsApp. Agora o corte vira mais compressão (fps/qualidade/bitrate menores), mantendo sempre os 6 s.
- `.sticker` respondendo figurinha com som (ex.: `/s -s`) perdia o áudio: a citação do WhatsApp não traz o som. Agora o original é lido do histórico, e as figurinhas com som enviadas pelo bot também passam a ser gravadas nele.
- `.sticker` com flag de formato (`-s`, `-c`, `-r`) respondendo figurinha animada falhava (o ffmpeg não decodifica WebP animado) ou virava estática quando a figurinha citada vinha sem `isAnimated`. Agora os quadros são extraídos com o sharp.
- Figurinhas com som eram gravadas vazias no histórico de mensagens: a conversão para JSON do Baileys não conhecia o campo do áudio.
- `.sticker` falhava ao baixar mídia antiga que o WhatsApp precisava reenviar: o Baileys chamava `ctx.logger`, que vinha `undefined`.
- Alerta de cookie expirado agora verifica se o `OWNER_NUMBER` corresponde a uma conta do WhatsApp e só inicia o cooldown após o envio ser aceito; falhas de destino/envio continuam elegíveis para nova tentativa.
- A sessão Baileys deixa de remover chaves Signal em uso, preservando a capacidade de decifrar mensagens após reinícios.
- Plugin `chatbot` deixa de usar atribuição lógica incompatível com o verificador de sintaxe carregado na inicialização.
- `.play`, `.song` e `.video` (download de áudio/vídeo do YouTube): a API de terceiros usada passou a redirecionar todo `downloadUrl` pra uma rede de anúncios em vez de servir o arquivo, quebrando os três comandos. Substituída por `yt-dlp` local (ver `lib/ytdlp.js`), com suporte opcional a cookies e Proof-of-Origin Token provider pra reduzir bloqueios do YouTube.
- `.play`/`.song`/`.video`/`.spotify`/`.tiktok`/`.twitter`: workaround pra bug aberto do yt-dlp ([#17389](https://github.com/yt-dlp/yt-dlp/issues/17389)) em que, com cookie anexado, o client padrão `tv_downgraded` retorna `UNPLAYABLE` em todo formato e o download falha com `The page needs to be reloaded.`. Forçado `player_client=default,web_embedded` até o upstream corrigir.
- `.video`/`.song`: título do YouTube às vezes vinha traduzido pro inglês em canais com metadata multilíngue, porque o yt-dlp manda `hl=en` por padrão quando nenhum `lang` é definido. Forçado `lang=pt` junto do `player_client`.
- `.play`/`.song`/`.video`/`.spotify`/`.tiktok`/`.twitter`: YouTube ocasionalmente rejeita um request com "Sign in to confirm you're not a bot" mesmo com cookie válido e não expirado (confirmado na produção: o mesmo vídeo que falhou funcionou de cara no retry manual segundos depois — bloqueio anti-bot transiente do lado do YouTube, não um problema de cookie ou de código). `runYtDlpWithRetry()` (`lib/ytdlpCore.js`) agora tenta de novo uma vez (2,5s de espera) quando o erro bate com esse padrão (ou o bug do "page needs to be reloaded") em en/pt/es, antes de reportar falha pro usuário.
- Modelo padrão do `/vision` (`GROQ_VISION_MODEL`) estava desatualizado como `qwen/qwen3.6-27b`; Groq descontinuou esse ID e passou a servir `qwen/qwen3.8-27b`. Corrigido em `config.js`, `.env.example` e `README.md`.
- Cookies do YouTube só ficam inválidos quando o yt-dlp informa expiração/rotação de forma explícita; bloqueios anti-bot, login requerido, reload e HTTP 403 deixam de disparar falsos alertas ou alterar a validade do perfil.

## [2026-08-23]

### Added

- Bancos de piadas internas vinculáveis a grupos, com aliases `bancopiadas`, `bpiadas` e `insidejokes`.
- Cadastro direto de piadas com tags e contexto no formato `<tags> | <contexto>`.
- Matching sem distinção de caixa ou acentos e seleção de todos os contextos compatíveis.
- Correlação de outras piadas do mesmo banco como referências de estilo quando um gatilho casa.
- Suporte do chatbot a imagens acionadas explicitamente por menção, resposta ou contexto interno.
- Suporte do `.vision` a figurinhas estáticas convertidas de WebP para PNG.
- Alias `toimg` para `.s2img`.
- Aliases `everson` e `everton` para `tagall/everyone`.
- Compatibilidade ampliada com identidades WhatsApp PN/LID/JID e device suffix.

### Changed

- Removido o fluxo guiado de cadastro de piadas; o cadastro direto é o único modo suportado.
- Chatbot ajustado para tom mais natural, menos sarcástico e menos provocativo.
- Flerte passou a ser apenas reativo, leve e condicionado a sinal explícito do usuário.
- Respostas curtas e risadas não devem gerar perguntas forçadas.
- Piadas internas passaram a ter prioridade comportamental no prompt quando uma tag casa.
- Prompt de piadas passou a evitar tarefas banais, memes, screenshots e punchlines genéricas.
- Imagens comuns deixaram de acionar o chatbot automaticamente.
- Tooltips, traduções, menus e ajuda passaram a exibir somente um prefixo válido do ambiente.
- Produção passou a acompanhar a branch `main` após integração da feature.

### Fixed

- Autorização owner/sudo em grupos com alternância entre PN, LID e JID.
- Matching de participantes com IDs bare, `@lid`, `@s.whatsapp.net` e sufixos de dispositivo.
- Retorno não booleano em `isOwnerOnly`.
- Exposição de raciocínio interno e tamanho excessivo em respostas de visão.

## [2026-08-22]

### Added

- Comando Groq Vision para análise de imagens.
- Configuração de modelo, tamanho, tokens e instruções do chatbot via ambiente.
- Integração Last.fm com cartão de faixa recente.
- Sistema de citações/quotely com preservação de respostas, ordem, avatares e agrupamento.

### Changed

- Separação entre proprietário do bot e metadados de autor/pacote de figurinha.
- Repositório e links de atualização alinhados ao fork `junglivre/MEGA-MD`.

### Fixed

- Formatação e limitação das respostas de visão.
- Substituição de menções LID por nomes de exibição quando disponíveis.

## Notas de manutenção

- Não registre segredos, tokens, números privados ou conteúdo de `.env.md` neste changelog.
- Mudanças de prompt devem informar o efeito comportamental pretendido.
- Mudanças de produção devem informar branch/processo somente quando operacionalmente relevante.
