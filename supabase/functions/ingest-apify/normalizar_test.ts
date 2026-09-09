// node --test supabase/functions/ingest-apify/normalizar_test.ts
//
// Payload sintético, escrito à mão. O que precisa de prova aqui não é a chamada
// HTTP: é a tradução de campo de terceiro e a recusa de virar zero.

import test from "node:test";
import assert from "node:assert/strict";

import { camadaDoPost, deveRemedir } from "../_shared/coleta.ts";
import { custoDoRun, normalizarDataset, normalizarHandle, postValido } from "./normalizar.ts";

const IG_PERFIL = {
  username: "@Candidato.Exemplo",
  followersCount: 12000,
  followsCount: 300,
  postsCount: 480,
  latestPosts: [
    {
      shortCode: "Cx1abc",
      timestamp: "2026-09-01T12:00:00.000Z",
      type: "Video",
      caption: "Visita ao hospital #saude",
      url: "https://www.instagram.com/p/Cx1abc/",
      likesCount: 1500,
      commentsCount: 210,
      videoPlayCount: 40000,
      hashtags: ["#Saude"],
    },
    {
      shortCode: "Cx2def",
      timestamp: "2026-08-28T09:30:00.000Z",
      type: "Sidecar",
      likesCount: 800,
      commentsCount: 40,
    },
  ],
};

const TT_POSTS = [
  {
    id: "7301",
    createTime: 1_788_264_000, // epoch em segundos = 2026-09-01T12:00:00Z
    text: "Reunião na zona leste",
    webVideoUrl: "https://www.tiktok.com/@exemplo/video/7301",
    diggCount: 900,
    commentCount: 55,
    shareCount: 120,
    collectCount: 33,
    playCount: 25000,
    hashtags: [{ name: "zonaleste" }],
    authorMeta: { name: "exemplo", fans: 8000, video: 210 },
  },
  { id: "7302", createTime: 1_788_350_400, authorMeta: { name: "exemplo" } }, // sem métrica nenhuma
];

test("instagram: perfil com posts embutidos vira uma conta e dois posts", () => {
  const [c] = normalizarDataset("instagram", [IG_PERFIL]);
  assert.equal(c.handle, "candidato.exemplo"); // sem @, minúsculo
  assert.equal(c.followers, 12000);
  assert.equal(c.postsCount, 480);
  assert.equal(c.posts.length, 2);

  const [p1, p2] = c.posts;
  assert.equal(p1.format, "reel");
  assert.equal(p2.format, "carrossel");
  assert.equal(p1.likes, 1500);
  assert.equal(p1.views, 40000);
  assert.deepEqual(p1.hashtags, ["saude"]);
  assert.equal(p1.publishedAt.toISOString(), "2026-09-01T12:00:00.000Z");
});

test("instagram: compartilhamento e salvamento não existem em dado público, e viram NULL", () => {
  const [c] = normalizarDataset("instagram", [IG_PERFIL]);
  // inv. 2 na origem: zero aqui inventaria mobilização que ninguém mediu.
  assert.equal(c.posts[0].shares, null);
  assert.equal(c.posts[0].saves, null);
  // E o carrossel não tem contagem de visualização: ausência, não zero.
  assert.equal(c.posts[1].views, null);
});

test("tiktok: item por post, autor aninhado, epoch em segundos", () => {
  const [c] = normalizarDataset("tiktok", TT_POSTS);
  assert.equal(c.handle, "exemplo");
  assert.equal(c.followers, 8000);
  assert.equal(c.posts.length, 1); // o segundo item não mede nada e foi descartado
  const p = c.posts[0];
  assert.equal(p.shares, 120); // única rede com compartilhamento público
  assert.equal(p.saves, 33);
  assert.equal(p.publishedAt.toISOString(), "2026-09-01T12:00:00.000Z");
  assert.deepEqual(p.hashtags, ["zonaleste"]);
});

test("post sem nenhuma métrica não vira medição", () => {
  const vazio = {
    externalId: "x",
    publishedAt: new Date(),
    format: null,
    caption: "",
    url: "",
    hashtags: [],
    likes: null,
    comments: null,
    shares: null,
    views: null,
    saves: null,
  } as const;
  assert.equal(postValido(vazio), false);
  assert.equal(postValido({ ...vazio, comments: 0 }), true); // zero medido é dado
});

test("item sem handle reconhecível é ignorado, não cria conta fantasma", () => {
  assert.deepEqual(normalizarDataset("instagram", [{ likesCount: 10 }, null, {}]), []);
});

test("handle canônico tira @, espaço e caixa", () => {
  assert.equal(normalizarHandle("  @Fulano_DE_Tal "), "fulano_de_tal");
  assert.equal(normalizarHandle(null), "");
});

test("custo só entra no ledger quando a Apify reporta número", () => {
  assert.equal(custoDoRun({ usageTotalUsd: 0.0123 }), 0.0123);
  assert.equal(custoDoRun({ usage: { USD: 0.5 } }), 0.5);
  assert.equal(custoDoRun({}), null);
  assert.equal(custoDoRun(null), null);
  assert.equal(custoDoRun({ usageTotalUsd: -1 }), null);
});

test("camadas por idade: horária, diária, semanal, congelada", () => {
  const agora = new Date("2026-09-09T12:00:00Z");
  const h = (horas: number) => new Date(agora.getTime() - horas * 3_600_000);
  assert.equal(camadaDoPost(h(5), agora), "horaria");
  assert.equal(camadaDoPost(h(48), agora), "diaria");
  assert.equal(camadaDoPost(h(24 * 10), agora), "semanal");
  assert.equal(camadaDoPost(h(24 * 40), agora), "congelado");
});

test("camada decide se vale gastar medição de novo", () => {
  const agora = new Date("2026-09-09T12:00:00Z");
  const publicado = new Date("2026-09-09T06:00:00Z"); // camada horária
  assert.equal(deveRemedir(publicado, null, agora), true, "nunca medido: mede");
  assert.equal(
    deveRemedir(publicado, new Date("2026-09-09T11:30:00Z"), agora),
    false,
    "meia hora depois: não gasta de novo",
  );
  assert.equal(deveRemedir(publicado, new Date("2026-09-09T10:00:00Z"), agora), true);

  const antigo = new Date("2026-07-01T00:00:00Z"); // congelado
  assert.equal(deveRemedir(antigo, null, agora), false, "post congelado não é remedido");
});
