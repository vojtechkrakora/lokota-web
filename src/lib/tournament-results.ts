import { z } from 'astro/zod';

const text = z.string().trim().min(1);
const count = z.number().int().nonnegative();
const figures = { full: count, spares: count, errors: count, total: count };
const player = z.object({ name: text, club: text, ...figures }).strict();
const pair = z.object({
  position: z.number().int().positive(),
  players: z.tuple([player, player]),
  ...figures,
  category: z.object({ label: text, position: z.number().int().positive() }).strict().optional(),
  qualificationPosition: z.number().int().positive().optional(),
  note: text.optional(),
  sourceArithmeticNote: text.optional(),
}).strict().superRefine((p, ctx) => {
  if (p.qualificationPosition && !p.category) ctx.addIssue({ code: 'custom', message: 'Qualification position requires a category', path: ['qualificationPosition'] });
  if (p.sourceArithmeticNote) return; // Explicitly documented original source figures only.
  p.players.forEach((player, index) => {
    if (player.full + player.spares !== player.total) ctx.addIssue({ code: 'custom', message: 'Player full + spares must equal total', path: ['players', index, 'total'] });
  });
  for (const key of ['full', 'spares', 'errors', 'total'] as const) {
    if (p.players[0][key] + p.players[1][key] !== p[key]) {
      ctx.addIssue({ code: 'custom', message: `Pair ${key} must match its two players`, path: [key] });
    }
  }
});

// Positions and names are deliberately not unique: retain source ties, typos and repeat starts.
export const tournamentResults = z.array(z.object({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  label: text,
  rankingConfirmed: z.boolean().optional(),
  pairs: z.array(pair).min(1),
}).strict()).refine(groups => new Set(groups.map(g => g.id)).size === groups.length, 'Result group IDs must be unique');
export type TournamentResults = z.infer<typeof tournamentResults>;

export const winnerSupplement = z.object({
  label: z.enum(['Muži', 'Ženy', 'Smíšené', 'Neregistrovaní']),
  groupId: text,
  position: z.number().int().positive(),
  players: z.tuple([text, text]),
  evidence: text,
}).strict();
export type WinnerSupplement = z.infer<typeof winnerSupplement>;
