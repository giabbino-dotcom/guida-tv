// Canali lineari di Now, con gli id usati dalla guida TV di Sky.
// Now non pubblica un elenco ufficiale dei canali per pass: `base: false` indica
// i canali di cui non c'è conferma. Partono nascosti e si attivano da "Canali".
const gruppo = (pass, base, ids) => ids.map((id) => ({ id, pass, base }));

export const CANALI = [
  // Sky Uno, Atlantic, Serie, Investigation, Documentaries, Nature, Arte, Comedy Central, MTV, History, TG24
  ...gruppo('Entertainment', true, [9115, 9095, 11244, 11246, 11239, 11242, 8473, 318, 9195, 9101, 9117]),
  // Sky Crime, Adventure, Voices, Classica, Gambero Rosso
  ...gruppo('Entertainment', false, [8336, 11889, 12255, 11437, 11055]),
  // Sky Cinema Uno, Stories, Collection, Family, Action, Suspense, Comedy, Romance, Drama
  ...gruppo('Cinema', true, [9044, 9034, 9047, 9042, 9050, 10515, 9039, 9055, 10518]),
  // Sky Cinema Uno +24
  ...gruppo('Cinema', false, [9037]),
  // Sky Sport 24, Uno, Calcio, Tennis, Arena, Basket, Max, F1, MotoGP, Golf
  ...gruppo('Sport', true, [9094, 9097, 9113, 11237, 9093, 9116, 9103, 9096, 9102, 10254]),
  // Sky Sport 251-259
  ...gruppo('Sport', true, [11497, 11496, 11494, 11490, 11491, 11492, 11386, 9046, 8613]),
  // Sky Sport Legend, Mix, 4K
  ...gruppo('Sport', false, [11910, 11909, 10013]),
];
