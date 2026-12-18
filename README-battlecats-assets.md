# Battle Cats asset integration

PlumeCore can render Battle Cats character animation using the public animation data and atlases served by [BattleCatsInfo](https://github.com/battlecatsinfo/img). The renderer adapter is based on the MIT-licensed [battlecats-animation-typescript](https://github.com/battlecatsinfo/battlecats-animation-typescript) project.

The adapter requests character animation descriptors and atlases at runtime from:

- Enemies: `https://raw.githubusercontent.com/battlecatsinfo/img/master/e/<id>/a` and `c.png`
- Cat units: `https://raw.githubusercontent.com/battlecatsinfo/img/master/u/<id>/a` and `c<form>.png`

It maps PlumeCore appearance states to the original four Battle Cats animation modes: walk, idle, attack, and knockback. These artwork/data assets are not copied into this repository. Battle Cats, its character designs, and original game assets remain the property of PONOS Corporation. This integration is a fan project and is not affiliated with or endorsed by PONOS.

## Original stage backgrounds

The sample project uses three original Battle Cats stage-background files (BG000, BG001, BG006), loaded by URL as image sprites. The source index lists these files as Battle Cats background artwork: [source list](https://elijah-james.github.io/dddddddddddd/htdocs/Sources.html). The backgrounds are hosted by the Battle Cats community wiki image CDN, not embedded or rehosted by this project.
