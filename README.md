# Simulated-Player-MCBE-Addon
My very own addon that allows you to create simulated players, control them, and even have an AI Brain in them (credits to the owner of AI Players Addon I modified it to be able to use Simulated Players.))

## Source and releases

The `Simulated Player BP` and `Simulated Player RP` directories contain the unpacked addon source. When either pack changes on `main`, GitHub Actions increments the patch version in both manifests, packages both directories into a `.mcaddon`, archives the package in `downloads/`, updates the stable latest download, and publishes a GitHub release with the package attached. On the next release run, existing release assets are also backfilled into `downloads/`, preserving the historical downloadable versions in the repository.

Download the latest build from [downloads/Simulated_Player-latest.mcaddon](downloads/Simulated_Player-latest.mcaddon), or browse the [version archive](downloads/README.md) and [GitHub Releases](https://github.com/ManykanD/Simulated-Player-MCBE-Addon/releases) for older builds.

Use the **Check addon** workflow in the Actions tab to manually validate the manifests, JavaScript syntax, and package format without publishing a release. It also runs automatically for pull requests and pushes that change either pack.

## Shared AI home

Use a stick on a bed to mark the world-wide AI home. Simulated players with an active brain spawn in a clear spot beside that bed when created or respawned; players with no brain or a paused brain do not use the home. The marker is saved with the world.

## Persona color limits

The current `@minecraft/server-gametest` `PlayerSkinData` supports a general skin color and Persona piece selection, but not separate hair, eye, or facial-hair tint colors. Those colors cannot currently be set through the public Script API.
