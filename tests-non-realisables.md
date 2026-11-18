# Tests non réalisables ou non compréhensibles

Tests du cahier « Geogirafe test book - GG.xlsx » (onglet Desktop, numéro = ligne de l'onglet) qui ne sont pas automatisés avec Playwright, avec la raison.
L'environnement de test est celui installé par `install.ps1` : thèmes `demo` / `demo_bis`, couches `demo_edit` / `demo_private`, utilisateur `admin`.

## 3D

- **#3** Shadowing is working with 3D tiles — Pas de tuiles 3D configurées dans l'environnement local.
- **#6** WFS query are seen on top of 3D tiles — Pas de tuiles 3D configurées dans l'environnement local.

## Authentication

- **#8** This test is not possible on demo, it has to be done on a real intranet instance with configured intranet network: https://camptocamp.github.io/c2cgeoportal/master/integrator/authentication.html#intranet — Nécessite une instance intranet avec réseau intranet configuré (le test le dit lui-même).
- **#9** Concerned mapserver layers: — Utilisateurs (est, ouest, multi), thèmes « Administration » / « Cadastre » et couches MapServer propres à l'instance de démo camptocamp.
- **#10** Should be tested on: https://geomapfish-demo-2-5-2fa.apps.openshift-ch-1.camptocamp.com/ — Instance de démo 2FA camptocamp, pas de 2FA dans l'environnement local.
- **#12** OIDC authentication — Pas de fournisseur OpenID Connect dans l'environnement local.
- **#13** Log in — GeoGirafe affiche les initiales de l'utilisateur, pas d'icône Gravatar (fonction ngeo non reprise).
- **#14** https://geomapfish-demo-fix-me.camptocamp.com/desktop_alt — Instance « desktop_alt » de la démo ; l'attente jusqu'à 10 minutes rend le test impraticable en automatique.
- **#194** OIDC login and hard refresh — Pas de fournisseur OpenID Connect dans l'environnement local.
- **#199** Anonymous rights with OIDC — Pas de fournisseur OpenID Connect dans l'environnement local.
- **#203** Custom logout redirection — customLogoutRedirectUrl n'existe que pour l'authentification OpenID Connect ; avec le login GeoMapFish (formulaire), la déconnexion ne redirige pas.

## Backgroundlayer selector

- **#244** Basemaps with opacity — Nécessite des fonds de plan configurés avec opacité et dans une autre projection, absents de l'environnement local.

## Cross section

- **#18** Raster profile — Profil raster : nécessite un service de profil / MNT, absent de l'environnement local.
- **#19** The right and bottom panels are displayed when activating the tool: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#20** Default settings are initialized correctly: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#21** Drawing, modifying, deleting the (profile) linestring: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#22** Drawing a new (profile) linestring: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#23** Modifying the (profile) linestring width: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#24** Synchronizing the graph and map views: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#25** Translating the (profile) linestring with the buttons and keyboard: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#26** Graph axis vertical exaggeration: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#27** Graph point size: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#28** Changing colors on the graph: — Coupe (cross-section) : nécessite un service LiDAR (pytree), absent de l'environnement local.
- **#29** Measuring on the graph: — Coupe (cross-section) : nécessite un service LiDAR (pytree) ; la vérification du presse-papier dans un bloc-notes est manuelle.
- **#30** Annotating on the graph: — Coupe (cross-section) : nécessite un service LiDAR (pytree) ; la vérification du presse-papier dans un bloc-notes est manuelle.
- **#31** Printing the graph: — Coupe (cross-section) : nécessite un service LiDAR (pytree) ; contrôle du SVG dans Inkscape manuel.
- **#32** Downloading the (profile) linestring: — Coupe (cross-section) : nécessite un service LiDAR (pytree) ; contrôle des fichiers dans QGIS manuel.
- **#33** Downloading the annotations: — Coupe (cross-section) : nécessite un service LiDAR (pytree) ; contrôle des fichiers dans QGIS manuel.
- **#252** Manque d'infos - "Fix regression with the cross-section" (aucun lien de MR dans le changelog) — Non compréhensible : « Manque d'infos », aucune étape ni résultat attendu décrit.

## Disclaimer

- **#36** Theme disclaimer — Nécessite un thème avec un disclaimer contenant un lien (thème « sante » de l'instance sitn), absent des données de démo.
- **#191** Disclaimer of a partially activated group — Nécessite un groupe avec disclaimer, absent des données de démo.

## Editing

- **#56** editingAttributesOrder metadata controls the order of the columns while editing — Métadonnée editingAttributesOrder de l'édition WFS ngeo sur la couche « polygon » de la démo ; l'édition OAPIF de GeoGirafe est pilotée par le schéma de la collection.
- **#57** readonlyAttributes metadata controls attributes that will be displayed in editing form but are readonly — Métadonnée readonlyAttributes de l'édition WFS ngeo sur la couche « polygon » de la démo ; non applicable à l'édition OAPIF des données locales.
- **#58** Editing enumerations (editingEnumerations metadata) — Métadonnée editingEnumerations des couches « line » / « point » de la démo ; non applicable à l'édition OAPIF des données locales.
- **#59** Low level editing tools — Nécessite le thème « Edit » et le groupe « Snapping » de la démo, avec couches accrochables configurées.

## Filters

- **#76** Save a custom filter — La gestion des filtres sauvegardés (sauvegarde, nommage) n'existe pas dans le filtre avancé de GeoGirafe.
- **#77** Change between two saved filters — La gestion des filtres sauvegardés (choix entre filtres) n'existe pas dans le filtre avancé de GeoGirafe.
- **#78** Load and change a custom filter — La gestion des filtres sauvegardés (écrasement) n'existe pas dans le filtre avancé de GeoGirafe.
- **#79** Remove custom filters — La gestion des filtres sauvegardés (suppression) n'existe pas dans le filtre avancé de GeoGirafe.
- **#80** Time filter on layers and feature query — Nécessite des couches temporelles (groupe « OSM Time »), absentes des données de démo.
- **#81** Time filtering is working — Nécessite des couches temporelles, absentes des données de démo.
- **#82** - Theme Demo — Nécessite des couches temporelles avec valeur par défaut (« OSM functions mixed / OSM Time »), absentes des données de démo.

## Formats

- **#183** COG — Non compréhensible : « COG / 1. Lab instance », aucune étape ni résultat attendu.

## Full-text search

- **#216** Search coordinates when map is in another projection — Nécessite un fond de plan dans une autre projection (tuiles vectorielles, Web Mercator), non configuré localement.

## Layertree

- **#91** Layer tree radio buttons (exclusiveGroup metadata) — Nécessite un groupe exclusif (métadonnée exclusiveGroup, groupe « Layers-exclusive »), absent des données de démo.
- **#99** In sub-group "OSM time" activate some layers. — Nécessite des couches temporelles (sous-groupe « OSM time »), absentes des données de démo.
- **#104** WMTS Layers is behaving correctly in layer tree — Nécessite une couche WMTS (« Main roads network »), absente des données de démo.
- **#106** Layertree is translated — Les noms de couches des données de démo ne sont pas traduits, la différence fr / en n'est pas vérifiable.
- **#111** https://geomapfish-demo-fix-me.camptocamp.com? — Fond de plan par défaut par thème (thèmes « Cadastre » / « Demo » de la démo), non configuré localement.

## Mapillary

- **#118** 1. Open the Streetview-Panel — Mapillary : nécessite une clé / configuration Mapillary, absente de l'environnement local.

## Mobile

- **#247** PWA — Installation d'une PWA sur l'écran d'accueil d'un appareil mobile : hors du périmètre de Playwright.

## Navigation

- **#123** Verify that the tiles with scale/query limite are working at high and low zoom levels. — Couche WMTS « Alpine Convention » avec limites d'échelle et interrogation, absente des données de démo.
- **#127** On the bookmark menu, navigation history is working — Le composant d'historique de navigation et de gestion des signets n'est pas inclus dans le frontend généré par le template GeoGirafe.

## Permalink

- **#134** ?dim_FLOOR=*&lang=fr&baselayer_ref=OSM map&baselayer_opacity=0&tree_time_osm_time_r_dp=2006-01%2F2013-12&tree_time_OSM functions=2006-01%2F2013-12&tree_time_osm_time_r_dp_2=2006-01%2F2013-12&tree_groups=QGIS server%2CPrivate group%2CQGIS server no WFS&tree_group_layers_Private group=osm_firestations_restricted — Permalien de l'instance de démo (couches QGIS server, Private group, OSM functions, dimension FLOOR…), absent des données locales ; pas de résultat attendu décrit.
- **#140** Shortlink with time layers — Nécessite des couches temporelles ; aucun résultat attendu décrit.

## Print

- **#147** Print A0 — Pas de modèle d'impression A0 dans le projet local (modèles A4 / A3 uniquement).

## Query

- **#152** WFS query with a lot of layers — Nécessite 10 à 20 couches interrogeables, les données de démo n'en ont que deux.
- **#153** Open a link automatically in query result — Nécessite la couche « OSM open » avec les attributs autolink_url / autolink_email de la démo.
- **#154** Tolerance with and whitout "queryIconPosition" metadata: — Nécessite la métadonnée queryIconPosition et les couches « two » / « Hobbies » de la démo.
- **#159** we should have a message like: maximal number of results (200) - number of results: 7454 - 136 results (in the current tab) — Nécessite plus de résultats que le maximum (200) ; les données de démo n'ont qu'une poignée d'objets ; pas d'étapes décrites.
- **#187** Query on grouped layer with different resolutions work (see https://gitlab.com/geogirafe/gg-viewer/-/work_items/657#note_2714342819 ) — Nécessite l'instance « cartolacote » et sa couche « Bâtiments publics ».
- **#215** Query an external ArcGIS WMS layer — Nécessite un serveur ArcGIS WMS.
- **#241** Query on WMTS layers sharing query layers — Nécessite plusieurs couches WMTS partageant des couches d'interrogation, absentes des données de démo.

## Streetview

- **#165** Street View preview (desktop_alt) — Street View : nécessite une clé Google Street View, absente de l'environnement local.

## User interface

- **#167** Log in or go to an instance with a big layertree — Nécessite une instance avec un très grand arbre de couches.
- **#170** Move and resize the infowindow — Aucun attribut de type lien « open » dans les données de démo pour ouvrir l'infowindow (couche « OSM open » de la démo).
- **#171** Move the share popup — Sur desktop, le partage est un panneau latéral fixe, pas une popup déplaçable.
- **#172** "Move the infowindow using metadata (desktop) — Nécessite la métadonnée d'ouverture de fenêtre du thème « Edit » / couche « Point » de la démo.
- **#180** User can record a video of its screen — L'enregistrement vidéo de l'écran demande une autorisation de capture d'écran du système, impossible en navigateur headless.
- **#186** An apk is built and offline mode works for WMTS — Nécessite la construction d'une APK Android et un appareil ; hors du périmètre de Playwright.

## Étapes non couvertes de tests automatisés

- **#55** (Editing) : test sur tablette (interface desktop) non couvert.
- **#62** (External data) : étape « ouvrir/fermer la description » : n'existe pas dans le panneau d'import.
- **#72** (Filters) : étape « Get data » : pas de bouton « Get data » dans le filtre avancé de GeoGirafe ; l'effet du filtre est vérifié par une interrogation sur la carte.
- **#74** (Filters) : étape « Get data » : idem #72.
- **#120** (Mouse informations) : altitude au clic droit : aucune source d'altitude configurée.
- **#188** (Editing) : étape 3 (instance sans service « edit ») : une seule instance.
- **#190** (Editing) : bascule vers un fond de plan en tuiles vectorielles et création de géométries 3D non couvertes.
- **#204** (Authentication) : partie loginMode = « oidc » : pas de fournisseur OpenID Connect.
- **#246** (Mobile) : la boîte de partage du système est simulée (navigator.share).
