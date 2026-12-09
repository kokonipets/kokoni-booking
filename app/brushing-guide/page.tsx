/* eslint-disable @next/next/no-img-element */

// Public brushing guide sent by the Instagram/Facebook "comment BRUSH" auto-DM.
// Lives at book.kokonipets.com/brushing-guide. The Meta Pixel (PageView) loads from layout.tsx.

const BRUSHES_URL =
  'https://www.amazon.com/shop/unicornpetgrooming/list/2L3QZY7K1ZFZ?ref_=aip_sf_list_spv_ons_mixed_d&tag=unicornpetgro-20&originMarketplaceId=ATVPDKIKX0DER'
const SPRAYS_URL =
  'https://www.amazon.com/shop/unicornpetgrooming/list/17HTNB5IO59LN?ref_=aip_sf_list_spv_ons_mixed_d&tag=unicornpetgro-20&originMarketplaceId=ATVPDKIKX0DER'

const coats = [
  { coat: 'Curly / long', breeds: 'Poodle, Doodle, Bichon, Shih Tzu, Maltese', brush: 'Slicker brush + metal comb', often: 'Every 1–2 days' },
  { coat: 'Double coat', breeds: 'Golden, Husky, Corgi, Pomeranian', brush: 'Undercoat rake + slicker brush', often: '2–3 times a week, daily when shedding' },
  { coat: 'Wiry', breeds: 'Schnauzer, Westie, most Terriers', brush: 'Slicker brush + metal comb', often: 'Once a week' },
  { coat: 'Short / smooth', breeds: 'Lab, Chihuahua, Frenchie, Pit Bull', brush: 'Rubber curry brush', often: 'Once a week' },
]

function Tip({ icon, children, tone = 'blue' }: { icon: string; children: React.ReactNode; tone?: 'blue' | 'mint' }) {
  const bg = tone === 'blue' ? 'bg-sky-50 border-sky-100' : 'bg-emerald-50 border-emerald-100'
  return (
    <div className={`flex gap-3 rounded-2xl border ${bg} p-4 text-gray-800`}>
      <span className="text-xl leading-6" aria-hidden>{icon}</span>
      <div className="leading-relaxed">{children}</div>
    </div>
  )
}

function H2({ children }: { children: React.ReactNode }) {
  return <h2 className="text-2xl font-bold text-sky-700 mb-3">{children}</h2>
}

export default function BrushingGuidePage() {
  return (
    <main className="min-h-screen bg-white">
      <div className="max-w-3xl mx-auto px-5 py-10 sm:py-14">
        <p className="text-center text-sm font-semibold tracking-widest text-sky-600 uppercase">KOKONI Pet Salon</p>
        <h1 className="mt-2 text-center text-3xl sm:text-4xl font-extrabold text-gray-900">Wylie&apos;s Free Brushing Guide</h1>

        {/* Intro */}
        <section className="mt-8 grid gap-6 sm:grid-cols-[2fr_3fr] items-start">
          <figure>
            <img src="/guide/wylie-baeli.jpg" alt="Wylie and Baeli at KOKONI" className="w-full rounded-2xl object-cover" />
            <figcaption className="mt-2 text-center text-sm text-gray-500">Wylie and Baeli at KOKONI</figcaption>
          </figure>
          <div className="space-y-3 text-gray-700 leading-relaxed">
            <h2 className="text-xl font-bold text-sky-700">Hi, I&apos;m Wylie 👋</h2>
            <p>
              I&apos;m the founder of <a className="text-sky-700 underline" href="https://kokonipets.com">KOKONI Pet Salon</a> in San Gabriel and{' '}
              <a className="text-sky-700 underline" href="https://www.unicornpetsalon.com/">Unicorn Pet Grooming</a> in Huntington Beach, with 12+ years at the grooming table.
            </p>
            <p>
              My journey started in 2011 with animal rescue work, and that&apos;s where my &quot;compassion first&quot; approach comes from. I&apos;m a graduate of Animal Behavior College and 4 Dog Grooming Academy, I specialize in Japanese-style grooming, and I placed 3rd at the 2023 Groom Expo West Rescue Round-Up.
            </p>
            <p>To me, grooming is about building trust, not just a look. My hope is to help more dogs feel safe and comfortable on the table.</p>
            <Tip icon="🫧" tone="mint">This guide shares the tricks I use every day, so your dog can stay tangle-free and happy at home too.</Tip>
          </div>
        </section>

        <hr className="my-10 border-gray-200" />

        {/* Which brush */}
        <section>
          <H2>Which brush, how often</H2>
          <p className="text-gray-700 mb-4">Find your dog&apos;s coat, grab the brush, and stick to the schedule.</p>
          <div className="overflow-hidden rounded-2xl border border-emerald-100">
            <table className="w-full text-left text-sm sm:text-base">
              <thead className="bg-sky-100 text-gray-900">
                <tr>
                  <th className="p-3 font-semibold">Coat type</th>
                  <th className="p-3 font-semibold hidden sm:table-cell">Example breeds</th>
                  <th className="p-3 font-semibold">Brush to use</th>
                  <th className="p-3 font-semibold">How often</th>
                </tr>
              </thead>
              <tbody className="bg-emerald-50">
                {coats.map((c) => (
                  <tr key={c.coat} className="border-t border-emerald-100 align-top">
                    <td className="p-3 font-semibold text-gray-900">
                      {c.coat}
                      <div className="sm:hidden mt-1 text-xs font-normal text-gray-500">{c.breeds}</div>
                    </td>
                    <td className="p-3 text-gray-700 hidden sm:table-cell">{c.breeds}</td>
                    <td className="p-3 text-gray-700">{c.brush}</td>
                    <td className="p-3 text-gray-700">{c.often}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-4 space-y-3">
            <Tip icon="💡">Never shave a double-coated dog to stop shedding. The undercoat protects them from heat and sun.</Tip>
            <Tip icon="🛍️" tone="mint">
              <p className="font-semibold">Shop what I use</p>
              <ul className="mt-1 list-disc pl-5">
                <li><a className="text-sky-700 underline" href={BRUSHES_URL} target="_blank" rel="noopener noreferrer sponsored">Brushes and combs</a></li>
                <li><a className="text-sky-700 underline" href={SPRAYS_URL} target="_blank" rel="noopener noreferrer sponsored">Detangling sprays</a></li>
              </ul>
              <p className="mt-2 text-sm text-gray-500">These are affiliate links. Thank you for your support. I donate my earnings to animal shelters 🐾</p>
            </Tip>
          </div>
        </section>

        <hr className="my-10 border-gray-200" />

        {/* How to brush */}
        <section>
          <H2>How to brush</H2>
          <p className="text-gray-700 mb-4">Brush all the way down to the skin, not just the top layer. Most mats start where the brush never reaches.</p>
          <ol className="list-decimal pl-6 space-y-2 text-gray-700 leading-relaxed">
            <li><b>Line brush.</b> Lift the hair with one hand, brush a thin row down to the skin, then move up a row.</li>
            <li><b>Hit the hidden spots.</b> Behind the ears, armpits, collar line, back of the legs, base of the tail.</li>
            <li><b>Do the comb test.</b> Run a metal comb from skin to tip. If it glides, you&apos;re done. If it snags, brush that spot again.</li>
            <li><b>Keep it short and sweet.</b> 5–10 minutes with treats beats one long fight.</li>
          </ol>
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { src: '/guide/slicker.jpg', cap: 'Line brushing: lift the hair, brush from the skin out' },
              { src: '/guide/comb.jpg', cap: 'The comb test: glide from skin to tip' },
              { src: '/guide/mats.jpg', cap: 'Looks brushed on top? Check underneath at the skin' },
            ].map((p) => (
              <figure key={p.src}>
                <img src={p.src} alt={p.cap} className="w-full aspect-[4/5] rounded-2xl object-cover" loading="lazy" />
                <figcaption className="mt-2 text-sm text-gray-500">{p.cap}</figcaption>
              </figure>
            ))}
          </div>
        </section>

        <hr className="my-10 border-gray-200" />

        {/* Mats */}
        <section>
          <H2>Working out mats</H2>
          <p className="text-gray-700 mb-4">Small, loose mats can come out at home. Go slow so it never hurts.</p>
          <ol className="list-decimal pl-6 space-y-2 text-gray-700 leading-relaxed">
            <li><b>Hold the mat at the base,</b> between the mat and the skin, so you&apos;re not pulling on your dog.</li>
            <li>
              <b>Loosen it</b> with a little{' '}
              <a className="text-sky-700 underline" href={SPRAYS_URL} target="_blank" rel="noopener noreferrer sponsored">detangling spray</a>{' '}
              (affiliate link) or cornstarch.
            </li>
            <li><b>Pick it apart</b> from the outside in with the end tooth of your comb.</li>
            <li><b>Finish with short slicker strokes,</b> then do the comb test.</li>
          </ol>
          <div className="mt-4">
            <Tip icon="✂️">Don&apos;t cut mats out with scissors. Skin gets pulled up into the mat and is very easy to cut.</Tip>
          </div>
        </section>

        <hr className="my-10 border-gray-200" />

        {/* Groomer */}
        <section>
          <H2>When to see a groomer</H2>
          <p className="text-gray-700 mb-4 leading-relaxed">
            Bring your dog in if the mats are tight against the skin, cover a large area, or your dog cries when you touch them. Sometimes a short fresh start is the kindest option, and coats grow back.
          </p>
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-6 text-center">
            <p className="text-lg font-bold text-gray-900">📍 Come see me at KOKONI Pet Salon in San Gabriel, Los Angeles</p>
            <a
              href="/book"
              className="mt-4 inline-block rounded-full bg-sky-600 px-6 py-3 font-semibold text-white shadow hover:bg-sky-700"
            >
              Book online
            </a>
            <p className="mt-4 text-gray-700">
              Follow{' '}
              <a className="text-sky-700 underline" href="https://www.instagram.com/wylieshenpet_groomer" target="_blank" rel="noopener noreferrer">@wylieshenpet_groomer</a>{' '}
              for more grooming tips.
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
