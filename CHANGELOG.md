# Changelog

## [0.8.0](https://github.com/spflueger/space-game/compare/v0.7.0...v0.8.0) (2026-12-20)


### Features

* **client:** Deep Space fleets follow the zoom, planets a bit larger ([7add4f0](https://github.com/spflueger/space-game/commit/7add4f0a366a9345e7a07167497e801b8d07a640))
* **client:** dense maps open at the own capital ([cf8430f](https://github.com/spflueger/space-game/commit/cf8430f0b73ab038eae8906651694111c346225d))
* **client:** detail level of the map from the planets' spacing on screen ([e933ae1](https://github.com/spflueger/space-game/commit/e933ae1f4ea94b50087e9cfd059347af597492f4))
* **client:** draw planets smaller on dense maps and zoom further in ([fae10dd](https://github.com/spflueger/space-game/commit/fae10dd0bc9e8f2b2eb89f7882e808bbe79faaa1))
* **client:** draw planets with less detail when they sit close on screen ([ac635f2](https://github.com/spflueger/space-game/commit/ac635f2e1b5e1092f6baa04c87e06ede949bdc49))
* **client:** home map control centres the own capital ([030ae05](https://github.com/spflueger/space-game/commit/030ae0579833203f63258ae596cad2f898b6e51c))
* **client:** smaller planets next to their spacing, capped on screen when zoomed in ([fedef42](https://github.com/spflueger/space-game/commit/fedef421c918f8dbcf0477438c920f7a7d7a4898))
* **client:** sub-sector overview with owned planets when zoomed far out ([6a12d93](https://github.com/spflueger/space-game/commit/6a12d938605036be68d282feffe11f8c9dd2671e))
* **client:** tap a sub-sector when zoomed far out to fly into it ([891f8f3](https://github.com/spflueger/space-game/commit/891f8f34fe3514735b8a97c094c83186968352a6))
* **client:** tint sub-sectors and name planets A1, B2, … on the map ([9eb2830](https://github.com/spflueger/space-game/commit/9eb28307e07b0caef2af15079e100a5827da2500))
* **client:** zoom in only until a few planets fill the screen ([ca18244](https://github.com/spflueger/space-game/commit/ca18244282b6dd67162ccbdc7947eb4f302447be))
* **prototype:** clusters distribution with galaxies packed from the centre (T191) ([1fbd61f](https://github.com/spflueger/space-game/commit/1fbd61fa15457eece24ea71b8ac8c91b18c462fa))
* **prototype:** clusters routes with links between neighbouring galaxies (T192) ([bd55c4e](https://github.com/spflueger/space-game/commit/bd55c4ec7d1fcb05f14b0d7b9247676031db16a6))
* **prototype:** Deep Space lane flights may take up to 2 rounds (T195) ([624b7e4](https://github.com/spflueger/space-game/commit/624b7e4f2f957523df54a34d7e66b3225c25cc26))
* **prototype:** galaxy outlines, sector tiers and galaxy settings in the client (T194) ([3bdb4dd](https://github.com/spflueger/space-game/commit/3bdb4dd10e5a6674babba478d55b59a9ab1c69f0))
* **prototype:** mixed-size sectors and bonus tiers on galaxy maps (T193) ([65a81fc](https://github.com/spflueger/space-game/commit/65a81fc1066c99ebdf2a7239dc7d496d5c5acf9a))
* **prototype:** sector bonus in the Deep Space preset, no rotation by default (T196) ([fb7048e](https://github.com/spflueger/space-game/commit/fb7048e60df6fd8d085335021f66ec009075f664))


### Bug Fixes

* **client:** drop the hover tooltip on lobby settings, the ? help is the one help ([7af23c4](https://github.com/spflueger/space-game/commit/7af23c44d4dc03f5d95beaaaa48d9160349fea27))
* **client:** home view zooms a little past the full-detail limit ([3297718](https://github.com/spflueger/space-game/commit/3297718522c997983d6c6d08e70acbc260b8840f))
* **client:** keep the setting help bubble beside the field instead of over it ([601ef9f](https://github.com/spflueger/space-game/commit/601ef9f130561c0a85ef5fd9b80a83faf6a44a4e))
* **client:** no owner badge on a Deep Space planet whose units are unknown too ([89a8b08](https://github.com/spflueger/space-game/commit/89a8b0873d97f9276f867a2d42ea42535919e59d))
* **client:** unknown-owner badge in Deep Space shrinks with its planet ([b3fe59a](https://github.com/spflueger/space-game/commit/b3fe59abe77722874f5bebac6550207201621a5a))


### Documentation

* **prototype:** draft DDR-014 galaxies and plan clusters tasks (T184) ([1059179](https://github.com/spflueger/space-game/commit/1059179d1b96dd22b5a97ea6bf6de50cd73db8cd))
* **prototype:** plan the map scale phase (detail levels, fixed spacing, galaxies) ([87dfe3e](https://github.com/spflueger/space-game/commit/87dfe3eca42939ebb125c83ff7f14aabb81d3123))
* **prototype:** record the zoom levels playtest ([4bb9f62](https://github.com/spflueger/space-game/commit/4bb9f62cb69cdd710e074191df790a31290e9795))
* **prototype:** settle DDR-014 open questions on lanes and tiers ([c814063](https://github.com/spflueger/space-game/commit/c81406365f0aa207d364140ed892c2219df8ab0b))

## [0.7.0](https://github.com/spflueger/space-game/compare/v0.6.0...v0.7.0) (2026-12-20)


### Features

* **client:** add the fan layout of the hand ([58ce751](https://github.com/spflueger/space-game/commit/58ce751b0d90d5a7f9a6670fc902558ebd23feba))
* **client:** let a ready still on its way be cancelled ([d1b08c1](https://github.com/spflueger/space-game/commit/d1b08c140e86fb12823a86b57b6f67340559295e))
* **client:** select, play and swipe on the fanned hand ([61eae29](https://github.com/spflueger/space-game/commit/61eae29d35cfe806821bfe6ac8641c6b17692032))
* **client:** show more of the fanned cards, lift on hover, play on click ([75f3afe](https://github.com/spflueger/space-game/commit/75f3afe2852631cff8537f657322250be79a7f53))
* **client:** show one screen per round phase ([8ef42a2](https://github.com/spflueger/space-game/commit/8ef42a23f0cda13cf2c72b7a68603fd1d1e77c9d))
* **client:** show the hand as a fan ([ca6abda](https://github.com/spflueger/space-game/commit/ca6abda704d9c0c00472e4050fb15cab468a2038))
* **client:** widen the card bar for a hand larger than the hand size ([fd8b87e](https://github.com/spflueger/space-game/commit/fd8b87e2deb7f1a5a1a41defa6d2618e98b81061))
* **engine:** add the round phases and the market phase length ([2cbc44e](https://github.com/spflueger/space-game/commit/2cbc44ec51fc7c81da540a2f2019368a71c29ce0))
* **server:** add the market phase between command phase and resolution ([465fc4d](https://github.com/spflueger/space-game/commit/465fc4dee912e093e5e363cb89c6aa040af562d0))


### Bug Fixes

* **client:** make spectating show the map and let spectators browse past rounds ([5c743ea](https://github.com/spflueger/space-game/commit/5c743ea0e853f6d7b30c88bd8df1751adb4feda1))
* **client:** mark ready only after the server accepted the orders ([7aeb7ba](https://github.com/spflueger/space-game/commit/7aeb7baad28536c83ad955cd8089dd031535138c))
* **client:** send only the newest orders and ready together with them ([2789d86](https://github.com/spflueger/space-game/commit/2789d864b54ef04cf22f132a3cacfc57c0a2c04d))
* **client:** show a card's choice and confirm bar above the lifted card ([287368e](https://github.com/spflueger/space-game/commit/287368e7d314b524ee07d4e02e0676baa8c6d0de))
* **client:** take the action budget from the server when the game starts ([04fa8ca](https://github.com/spflueger/space-game/commit/04fa8ca414e53e411c10252b001b12b7d45ddd7f))


### Documentation

* **adr:** record ADR-002 server-authoritative client ([09c2b1d](https://github.com/spflueger/space-game/commit/09c2b1d1ae1f5e9c206d8b0096f00a5d57d67900))
* **domain:** record DDR-013 market phase and fanned hand, plan its tasks ([76b9a1d](https://github.com/spflueger/space-game/commit/76b9a1d0e66e943918c9114e369c9fa75bffcc7b))

## [0.6.0](https://github.com/spflueger/space-game/compare/v0.5.0...v0.6.0) (2026-12-19)


### Features

* **client:** move ready into the top bar and the rest into a menu ([#30](https://github.com/spflueger/space-game/issues/30)) ([258446a](https://github.com/spflueger/space-game/commit/258446a0d144d525f173e8856386f6280e39b902))
* **client:** open the god view and whole-game replay to everyone after the game ([df30a12](https://github.com/spflueger/space-game/commit/df30a129eebb3d618b41f2aa489d251f4ed99f18))
* **engine:** let the long-range scanner scan by itself in deep space ([4290863](https://github.com/spflueger/space-game/commit/429086330145a7bf4fc50a43a30d05af46c96f5c))
* **engine:** rebalance the command deck and remember scanned equipment ([020fc97](https://github.com/spflueger/space-game/commit/020fc97aa488bbf6b4abdf867fb1eb06c9f3cde6))


### Bug Fixes

* **client:** route the card zoom leader lines around the card ([#31](https://github.com/spflueger/space-game/issues/31)) ([f09cc13](https://github.com/spflueger/space-game/commit/f09cc133e0de2418d7f72d059bf9e8229d4dea86))

## [0.5.0](https://github.com/spflueger/space-game/compare/v0.4.0...v0.5.0) (2026-12-19)


### Features

* **cards:** add expiring credits, the economy ladder and new top-tier cards ([2ced634](https://github.com/spflueger/space-game/commit/2ced634e2fbda889ed4fa6332787111d9adc703e))
* **cards:** disable market rerolls while credits expire ([d4b85f9](https://github.com/spflueger/space-game/commit/d4b85f9ec612be5c93b96ba46bdb29629fbb8ee5))
* **client:** battle log in a drawer on the left of the map ([be500dd](https://github.com/spflueger/space-game/commit/be500dd231679d54fe0942d680fba6a8393e1434))
* **client:** battle odds page linked from the lobby's combat settings ([f771f87](https://github.com/spflueger/space-game/commit/f771f87f6e5541b2e34cf77031b3c12771721425))
* **client:** card zoom by input type ([6a82cde](https://github.com/spflueger/space-game/commit/6a82cdeecc706a51f734e5f3ceee550830b591eb))
* **client:** fit the top bar and the drawer on tablets ([4b9edc2](https://github.com/spflueger/space-game/commit/4b9edc253e6852fd419b2e09cf97082d8b69a20f))
* **client:** float the card bar over the bottom of the map ([2909b38](https://github.com/spflueger/space-game/commit/2909b38e930734ec18375336aa408129097dae33))
* **client:** give every card one playing-card shape ([c3a2723](https://github.com/spflueger/space-game/commit/c3a27231c1ad6c3896e46275d8b62cfa39ab018c))
* **client:** input type next to the layout mode ([47fc093](https://github.com/spflueger/space-game/commit/47fc09387fa99ea27494bede3d1f029b6e52bf24))
* **client:** move the orders into a second drawer tab on the left ([0ac7d05](https://github.com/spflueger/space-game/commit/0ac7d0523858096689e2ff1ca6fb1b6bb13780b3))
* **client:** one market view with a drawer on desktop and a tab on phones ([0b27ec5](https://github.com/spflueger/space-game/commit/0b27ec57455a2daf4d92bd307694cd2dd0dce2db))
* **client:** phone card flow keeps the map free while a card picks a planet ([19d130f](https://github.com/spflueger/space-game/commit/19d130f2659b585baaaaac895f512c8901f157c4))
* **client:** port deep space to the map with ranges, fleet cards and dev history ([5664180](https://github.com/spflueger/space-game/commit/56641805560bee836d8e737fccc15c69729a6436))
* **client:** set planets per player in the lobby ([67f1822](https://github.com/spflueger/space-game/commit/67f18220351c2f4027e0e352cbba57a95c1dc09f))
* **client:** show the card target prompt as a banner on the map ([904a979](https://github.com/spflueger/space-game/commit/904a9794471c743d486d42c1ed21c6f69206d165))
* **engine:** blockade card ([50885a6](https://github.com/spflueger/space-game/commit/50885a6824791681e035fefae95c77e6c1b5ddd6))
* **engine:** no sieges, no siege block and no passive production by default ([ac9b2ea](https://github.com/spflueger/space-game/commit/ac9b2ea7a327f8d5e2814a695a667773df729feb))
* **engine:** port the deep space engine, fleet assault, dev view and bots ([e65f46b](https://github.com/spflueger/space-game/commit/e65f46beb729eb237cc663d67cb652136f7cde2f))
* **prototype:** card zoom notes that point at the icon bubbles ([0407524](https://github.com/spflueger/space-game/commit/0407524407c6bf7cae796356c4319d80e4af467d))


### Bug Fixes

* **client:** select the clicked copy of a card held twice ([bd15f5c](https://github.com/spflueger/space-game/commit/bd15f5ce82fb6f845e56d71a3025bf08a92fdfc9))
* **engine:** only a siege from the round start voids a scan ([71b3811](https://github.com/spflueger/space-game/commit/71b3811cb87c3cf1b7c2b5d24ff8c0b431cbc8bb))


### Documentation

* **domain:** bring the deep space ddr and spec up to the ported branch ([b531841](https://github.com/spflueger/space-game/commit/b5318416f441b7a272d180fef96af8fcbaae4352))
* **prototype:** knocked-out players already get the spectator view ([dd21d35](https://github.com/spflueger/space-game/commit/dd21d35caf256db803a429a7877a042472cdce44))

## [0.4.0](https://github.com/spflueger/space-game/compare/v0.3.0...v0.4.0) (2026-12-18)


### Features

* **client:** ready buttons name the action of a press ([e8e9fc7](https://github.com/spflueger/space-game/commit/e8e9fc7ae845bf4dabb5a94f42c42fb9904742f6))
* **client:** send the server-issued player id with every request ([e4186b6](https://github.com/spflueger/space-game/commit/e4186b641be2ffd414453df0c23d8bb0849d5454))
* **client:** watch casual rooms without a seat ([bfc8bd4](https://github.com/spflueger/space-game/commit/bfc8bd44584ec7f4a0ce28a8952f5ec61373dcc9))
* **prototype:** ally effects replace colour combos ([e362b1a](https://github.com/spflueger/space-game/commit/e362b1a7e0d1fa74525fa8eeb24291433b635d25))
* **prototype:** base + planets action budget for the command deck ([b5094db](https://github.com/spflueger/space-game/commit/b5094db9cca40de8956d21496a94200693b8f04b))
* **prototype:** capitals, capital placement, warp routes and symmetric extra routes ([6e72143](https://github.com/spflueger/space-game/commit/6e7214376f0470219828a9cd775703000f3eefbc))
* **prototype:** card faces with icon bubbles ([dce791b](https://github.com/spflueger/space-game/commit/dce791bcfe13a107663d60a208a0be3693e03272))
* **prototype:** card plays cost actions, +actions cards add some ([96ac369](https://github.com/spflueger/space-game/commit/96ac369567665b9672e8a6195532d56568e40b14))
* **prototype:** card top bubbles, role icon and tooltip removal ([eb41d9b](https://github.com/spflueger/space-game/commit/eb41d9b554be774e93a1ea1a793f86224fa087f2))
* **prototype:** discard the whole hand and draw fresh each round ([7f4bf4b](https://github.com/spflueger/space-game/commit/7f4bf4b987583a776c8d904c48765d218accce2d))
* **prototype:** equipment destruction types ([44d71d9](https://github.com/spflueger/space-game/commit/44d71d9ee59d320165cfba2c13e669ffd57ead81))
* **prototype:** horizontal swipe shelves for trade row and consumables ([30a0e3f](https://github.com/spflueger/space-game/commit/30a0e3f879f0ce9130cba32ade9d2bf0fec7d6e5))
* **prototype:** instant draws on the server and for bots ([c75b5f8](https://github.com/spflueger/space-game/commit/c75b5f8ade4e9a6d4689c843a4fc25d5756ba7c1))
* **prototype:** instant draws that lock the play ([abe324c](https://github.com/spflueger/space-game/commit/abe324cd7c2011bce54cebaf55e890cd8f9b9cf6))
* **prototype:** new card table and decks ([cdddec0](https://github.com/spflueger/space-game/commit/cdddec0bb45d8793a78e9576db89c605b6eab1ef))
* **prototype:** play draw cards at once from the hand bar ([3975268](https://github.com/spflueger/space-game/commit/3975268ef7148f6b016246f0f7eef0d3be862c7a))
* **prototype:** trade row in the view, bots and client ([73eec42](https://github.com/spflueger/space-game/commit/73eec42532e1a8dcf0ff3546807746b58ce55032))
* **prototype:** trade row with blind bids in the engine ([f04b63f](https://github.com/spflueger/space-game/commit/f04b63f37a7271b0352c8fb382134896216605cb))
* **prototype:** unified card bubbles, styled tooltips and long-press zoom ([0deb5ee](https://github.com/spflueger/space-game/commit/0deb5eec1a9fcedb6619241836b1a0f6e04734be))
* **server:** server-issued player ids instead of seat tokens and profile cookie ([a56f3f2](https://github.com/spflueger/space-game/commit/a56f3f28bffebb6c64342f2081da18bbffc465d9))
* **server:** watchers for casual rooms ([14bbe49](https://github.com/spflueger/space-game/commit/14bbe494372458b95c057f5198f5009a1c91dbc8))


### Documentation

* **prototype:** draft the learned playtest agent design ([af7d1c8](https://github.com/spflueger/space-game/commit/af7d1c87655088d6d531b7e50137d2b91bf60ba9))
* **prototype:** restore the task archive truncated by the T133 commit ([0bea43e](https://github.com/spflueger/space-game/commit/0bea43e4b21423e63b5d8428bec67094a2c3d12a))
* **prototype:** spec command deck rebuild (DDR-010) ([5a45516](https://github.com/spflueger/space-game/commit/5a4551625bd3a47ecd5a222520b1a69a1837c00e))
* **prototype:** spec server-issued player ids instead of seat tokens and profile cookie ([e77cfb2](https://github.com/spflueger/space-game/commit/e77cfb24791a6cf783c035936e9366aa47929ec9))
* **prototype:** spec watchers for casual rooms ([f21ad00](https://github.com/spflueger/space-game/commit/f21ad0011a07bdca8ce78b88e590a7c9b1499241))

## [0.3.0](https://github.com/spflueger/space-game/compare/v0.2.0...v0.3.0) (2026-12-17)


### Features

* **bot:** play card alternatives, muster with spare actions and keep the best cards ([1fa6a7b](https://github.com/spflueger/space-game/commit/1fa6a7bcf97e58907e3508d5e7df6fd274e1ab9b))
* **client:** effect choice, keep and reroll buttons, muster and production network info ([ed7e608](https://github.com/spflueger/space-game/commit/ed7e60831cb268af9a03c140ac8a8eb2e807e4c6))
* **engine:** two-effect cards, capital production network, muster and market rerolls ([521da63](https://github.com/spflueger/space-game/commit/521da63caeec7ab770613b36701a53c181c212bc))
* **server:** reroll the market offers at once while planning ([e36a269](https://github.com/spflueger/space-game/commit/e36a2699fa4fb3f69e4ddb93463f46df64a27620))


### Documentation

* **ddr:** add DDR-009 command deck overhaul ([7b3321f](https://github.com/spflueger/space-game/commit/7b3321f6152c93ea53323bb24c9e22356ab2ae20))
* **prototype:** spec the command deck overhaul settings and controls ([f35ada4](https://github.com/spflueger/space-game/commit/f35ada46ec9f2743b917b9141444c61dd3d91faa))

## [0.2.0](https://github.com/spflueger/space-game/compare/v0.1.1...v0.2.0) (2026-12-17)


### Features

* **client:** room list, shared identity, fixed ready bar, left log and surrender ([aed81ba](https://github.com/spflueger/space-game/commit/aed81ba6c03054ee9b373b8209078beb039f0a48))
* **engine:** add surrender transition and planet count limits ([d9b9244](https://github.com/spflueger/space-game/commit/d9b924439e1c3bc8d176c7b9f99541771899aef0))
* **server:** browser profile identity, room list, surrender and spectators ([2ca847a](https://github.com/spflueger/space-game/commit/2ca847af1885734942cb143dc1fbf1aa7e3c756c))


### Documentation

* **prototype:** spec identity, rooms, surrender, spectating and planet limits ([ab62f28](https://github.com/spflueger/space-game/commit/ab62f2825e272fdf394a06115f78e6b40232eb57))

## [0.1.1](https://github.com/spflueger/space-game/compare/v0.1.0...v0.1.1) (2026-12-17)


### Documentation

* **release:** drop unneeded workflow-permissions setup ([03f3f34](https://github.com/spflueger/space-game/commit/03f3f3482012a608479c8d6b13dc48a5924fed87))
