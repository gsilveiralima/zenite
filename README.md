# Zênite

Quando a Estação Espacial Internacional cruza o seu céu: contagem da próxima passagem, radar, globo noturno e transmissão ao vivo.

App publicado: https://orchid-clear-crystal-hill.grok.me

## Escuta e traduções

A aba Escuta reúne as falas públicas da missão lunar (Artemis II) e da ISS, já gravadas, sem rádio. Cada dia tem uma página HTML que qualquer pessoa abre pelo link.

- Índice: https://orchid-clear-crystal-hill.grok.me/escuta.html
- Exemplo, estação: https://orchid-clear-crystal-hill.grok.me/escuta/estacao-20261231.html
- Exemplo, Lua: https://orchid-clear-crystal-hill.grok.me/escuta/lunar-20260410.html

As traduções para português do Brasil das falas já transcritas ficam em [src/lib/iss/voice-pt.json](src/lib/iss/voice-pt.json). A página HTML mostra esse texto para quem tiver o link. Em uma fala ainda sem tradução, o botão **Traduzir para português** gera o texto na hora.

## Rodar

```bash
npm install
npm run dev
```

Desenvolvido por Gabriel Silveira Lima.
