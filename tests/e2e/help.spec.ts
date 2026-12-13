// L'aide intégrée, ouverte depuis le haut du panneau : courte, en français, sans aucune ressource externe. La
// fixture `guard` vérifie qu'elle n'émet aucune requête.

import type { Locator, Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PGM0, replaceLine, text } from '../cobol/pgm0.ts';
import { expect, test } from './fixtures.ts';

/** Les mots que le glossaire demande d'éviter : ses lignes « _Avoid_: fichier, membre, objet ». */
const AVOIDED = readFileSync(new URL('../../GLOSSARY.md', import.meta.url), 'utf8')
  .split('\n')
  .flatMap((line) => /^_Avoid_:(.*)$/.exec(line.trim())?.[1]?.split(',') ?? [])
  .map((word) => word.trim());

/** Le bouton « Aide », en haut du panneau. */
function helpButton(page: Page): Locator {
  return page.getByRole('banner').getByRole('button', { name: 'Aide' });
}

/** Ouvre l'aide d'un clic sur son bouton : la fenêtre « Aide ». */
async function openHelp(page: Page): Promise<Locator> {
  await helpButton(page).click();
  const help = page.getByRole('dialog', { name: 'Aide' });
  await expect(help).toBeVisible();
  return help;
}

test('l’aide s’ouvre au clavier depuis le haut du panneau et se ferme avec Échap', async ({ app, page }) => {
  await app.open();
  const button = helpButton(page);

  await button.focus();
  await page.keyboard.press('Enter');
  const help = page.getByRole('dialog', { name: 'Aide' });
  await expect(help).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
  await expect(button, 'le focus revient sur le bouton').toBeFocused();
});

test('l’aide part de ce que montre RTC : le message qui fait d’une source un cas pour NetDiff', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Change Summary');
  await expect(help).toContainText('« Unable to Open Incomplete Aggregate Change » (CRRTC5062W)');
});

test('l’aide dit comment coller : chaque change set dans l’ordre de « Date Modified », l’Après et l’Avant suivant toujours', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText("Ouvre chaque change set du Work Item dans le détail");
  await expect(help).toContainText("dans l'ordre de la colonne « Date Modified »");
  await expect(help).toContainText("toujours l'Après d'un change set et l'Avant du suivant, même s'ils semblent identiques");
  // RDz montre l'Après à gauche : le relecteur qui copierait le volet de gauche en premier inverserait la paire.
  await expect(help).toContainText("Dans le comparateur RDz, l'Après est à gauche et l'Avant à droite");
});

test('l’aide décrit le panneau de gauche : les sources, la frise, la carte de collage, les alertes, et le diff toujours affiché à droite', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: 'Le panneau et le diff net' })).toBeVisible();
  await expect(help).toContainText('Le panneau de gauche gère les sources');
  await expect(help).toContainText('Un clic sur un point de la frise rouvre son étape');
  await expect(help).toContainText("À l'étape « Diff net », le panneau montre toutes les alertes de la source");
  await expect(help).toContainText('Le diff net reste affiché à droite pendant la saisie');
  await expect(help).toContainText("Il se met à jour dès qu'un change set est complet");
});

test('l’aide décrit la liste des sources : une ligne par source, ses chiffres, le clic, « + Source », la ✕ et « Annuler »', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('en haut, la liste des sources du Work Item');
  await expect(help).toContainText(
    "Chaque ligne de la liste donne le nom d'une source, les lignes ajoutées et supprimées par son diff net (+12 −3), son nombre de chevauchements (◆) et un point orange",
  );
  await expect(help).toContainText("Un clic sur une ligne affiche sa source, à l'étape où tu l'avais laissée");
  await expect(help).toContainText('« + Source », sous la liste, en ajoute une');
  await expect(help).toContainText("La ✕ qui apparaît au survol d'une ligne, ou quand le clavier y est, retire sa source ; « Annuler » la rétablit");
});

test('l’aide décrit les boutons de navigation : le compte, le tour, les chevauchements, et les raccourcis qu’ils doublent', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: 'Naviguer dans le diff' })).toBeVisible();
  await expect(help).toContainText('les boutons ↑ et ↓ passent à la différence précédente ou suivante, comme P et N, ou Ctrl+, et Ctrl+.');
  await expect(help).toContainText("l'infobulle de chaque bouton rappelle son raccourci");
  await expect(help).toContainText("« Différence 3 sur 12 » dit où tu en es, « 12 différences » quand aucune n'est sélectionnée");
  await expect(help).toContainText('Après la dernière différence, la navigation revient à la première');
  await expect(help).toContainText('Si la source a des chevauchements, un second groupe ↑ ↓ les parcourt, bandeaux compris, comme ⇧C et C');
  await expect(help).toContainText('Échap désélectionne');
});

test('l’aide décrit l’outline : ce qu’elle liste, le côté affiché, la portée d’un nœud, la mise en évidence et le saut', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: "L'outline" })).toBeVisible();
  await expect(help).toContainText(
    "La colonne « Outline », à droite du diff net, liste dans l'ordre du texte les divisions, les sections et les paragraphes d'un côté du diff net",
  );
  await expect(help).toContainText('Une copy sans division montre ses sections et ses paragraphes au premier niveau');
  await expect(help).toContainText('PROGRAM-ID, FILE-CONTROL et les autres paragraphes des deux premières divisions');
  await expect(help).toContainText("les commentaires placés juste au-dessus d'un en-tête appartiennent au nœud qui précède");
  await expect(help).toContainText("L'outline montre un côté à la fois, l'Après à l'ouverture");
  await expect(help).toContainText(
    "Un clic dans le code de la colonne de gauche montre l'outline de la base reconstituée, un clic dans celle de droite l'outline de l'Après",
  );
  await expect(help).toContainText('la bascule Base / Après de son en-tête fait de même');
  await expect(help).toContainText('une ligne inchangée garde le côté affiché');
  await expect(help).toContainText("un clic sur la case vide d'une rangée, en face d'un ajout ou d'une suppression, montre le côté de cette case");
  await expect(help).toContainText("Le côté est gardé d'une source à l'autre et d'une vue à l'autre");
  await expect(help).toContainText("L'outline met en évidence le nœud où tu es : le plus profond qui contient la ligne cliquée");
  await expect(help).toContainText("Dans une différence, c'est le nœud de la ligne cliquée");
  await expect(help).toContainText("pour une case vide, celui de la ligne juste au-dessus de l'endroit où manquent les lignes");
  await expect(help).toContainText('Faire défiler le diff ne le déplace pas');
  await expect(help).toContainText('Un clic sur un nom amène son en-tête, du côté affiché, à 40 px du haut du diff');
  await expect(help).toContainText("depuis l'outline de la base, c'est la ligne de la base, même l'en-tête d'un paragraphe supprimé");
  await expect(help).toContainText('La différence sélectionnée et la mise en évidence des occurrences restent ce qu');
  await expect(help).toContainText('Le nœud cliqué devient le nœud mis en évidence');
});

test('l’aide dit que l’outline suit la navigation, sans changer de côté', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText("L'outline suit aussi la navigation, sans changer de côté");
  await expect(help).toContainText(
    "N et P, un clic sur le ruban ou sur le numéro d'une ligne d'une différence, C et ⇧C, un clic sur le repère d'un chevauchement ou sur la barre de son bandeau mettent en évidence le nœud de la différence ou du chevauchement sélectionné",
  );
  await expect(help).toContainText("la ligne juste au-dessus de l'endroit où manquent ses lignes");
  await expect(help).toContainText("F7 et ⇧F7, celui de l'occurrence atteinte");
  await expect(help).toContainText('Seuls un clic dans le code et la bascule Base / Après changent de côté');
  await expect(help).toContainText('Un nouveau diff net, après un toggle ou un collage, efface la mise en évidence');
  await expect(help).toContainText("de retour sur une source, l'outline met en évidence le nœud de sa différence ou de son chevauchement encore sélectionné");
  await expect(help).toContainText("Après un saut vers un nom de l'outline, N et P partent de la différence sélectionnée s'il y en a une, sinon de l'écran");
});

test('l’aide décrit l’arbre de l’outline : réduire et développer un nœud, et le clavier', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText("Le triangle ▾ d'une division ou d'une section la réduit d'un clic, comme dans RDz, et ▸ la développe");
  await expect(help).toContainText(
    "L'outline est toute développée à chaque nouveau diff net, et quand tu passes à l'autre côté ou à une autre source ; ce que tu as réduit n'est retenu nulle part",
  );
  await expect(help).toContainText("Le nœud mis en évidence développe ses parents réduits, comme « Lier à l'éditeur » dans RDz");
  await expect(help).toContainText("Tab mène à l'outline, sur le nœud mis en évidence, ou à défaut sur le premier");
  await expect(help).toContainText("↑ et ↓ passent d'un nœud à l'autre, → développe un nœud ou va à son premier enfant, ← le réduit ou va à son parent");
  await expect(help).toContainText("Entrée saute au nœud, le focus restant dans l'outline");
  await expect(help).toContainText('les raccourcis du diff (N, P, C, F7, Échap) y gardent leur effet');
});

test('l’aide décrit les repères de l’outline, la règle de portée qu’ils suivent et le cas du renommage', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Chaque nœud porte un repère du diff net, à droite de son nom, de la couleur des repères du ruban');
  await expect(help).toContainText("ajouté, son nom n'existe que dans l'Après ; supprimé, il n'existe que dans la base reconstituée");
  await expect(help).toContainText('modifié, il existe des deux côtés et le diff net touche ses lignes du côté affiché');
  await expect(help).toContainText("par son nom, casse ignorée, celui d'un paragraphe qualifié par sa section");
  await expect(help).toContainText(
    "Un paragraphe renommé apparaît donc supprimé sous son ancien nom, dans l'outline de la base, et ajouté sous le nouveau, dans celle de l'Après",
  );
  await expect(help).toContainText('pense à vérifier les PERFORM qui l');
  await expect(help).toContainText('Un paragraphe déplacé apparaît modifié des deux côtés');
  await expect(help).toContainText('Le repère se pose sur le nœud le plus profond qui contient chaque ligne touchée');
  await expect(help).toContainText("la seule modification de la boîte de commentaires d'un paragraphe marque le paragraphe qui précède");
  await expect(help).toContainText("Chaque parent d'un nœud marqué est marqué modifié, sauf s'il est lui-même ajouté ou supprimé");
  await expect(help).toContainText('Un losange orange marque le nœud qui contient un chevauchement, bandeaux compris, et ses parents');
  await expect(help).toContainText('« Ignorer les espaces » et « Ignorer la casse » compris');
});

test('l’aide dit la limite qu’aucun contrôle ne détecte : un change set oublié', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: "Ce qu'aucun contrôle ne détecte" })).toBeVisible();
  await expect(help).toContainText('Un change set oublié est compté comme écart tiers');
});

test('l’aide décrit le repli du panneau : la bande qui garde le nom de la source, la réouverture, le panneau déplié à chaque ouverture', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Le bouton « Replier le panneau », en bas du panneau, le réduit à une bande étroite');
  await expect(help).toContainText('qui garde le nom de la source affichée');
  await expect(help).toContainText("Le bouton » de la bande rouvre le panneau tel qu'il était");
  await expect(help).toContainText("NetDiff s'ouvre toujours avec le panneau déplié");
});

test('l’aide décrit le repli de l’outline : la bande qui garde le nom du nœud mis en évidence, le côté gardé, l’outline ouverte à chaque ouverture', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText(
    "Le bouton « Replier l'outline », en bas de sa colonne, la réduit à une bande étroite qui garde, écrit de haut en bas, le nom du nœud mis en évidence",
  );
  await expect(help).toContainText('la bande change de nom avec lui');
  await expect(help).toContainText("replier ou rouvrir l'outline ne change ni le côté affiché, ni le nœud mis en évidence");
  await expect(help).toContainText('Replie aussi le panneau pour donner toute la largeur au diff');
  await expect(help).toContainText("NetDiff s'ouvre toujours avec l'outline ouverte");
});

test('l’aide rappelle la confidentialité : rien ne quitte le navigateur, rien n’est conservé', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Rien ne quitte le navigateur');
  await expect(help).toContainText("rien n'est conservé");
});

test('l’aide décrit les guides d’indentation : où ils se dessinent, et sur quelles lignes', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: "Guides d'indentation" })).toBeVisible();
  await expect(help).toContainText('tous les 3 caractères à partir de la Colonne B (colonnes 12, 15, 18…)');
  await expect(help).toContainText('dans les blancs en tête de ligne');
  await expect(help).toContainText('la colonne 7 ne compte pas');
  await expect(help).toContainText("Une ligne blanche prend l'indentation de la plus indentée de ses voisines");
});

test('l’aide décrit le réglage des guides par ⚙, et le favori qui retient les guides et le thème', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Le bouton ⚙, en haut du panneau, règle leur pas (de 1 à 12 caractères)');
  await expect(help).toContainText('et la colonne du premier guide (de 8 à 72)');
  await expect(help).toContainText('« Aucun guide »');
  await expect(help).toContainText("Une valeur hors de ces bornes est refusée, et l'ancienne gardée.");
  await expect(help.getByRole('heading', { name: 'Retrouver ses réglages' })).toBeVisible();
  await expect(help).toContainText("Le réglage des guides et le thème s'écrivent dans l'adresse de la page");
  await expect(help).toContainText('#guides=8,4&theme=clair');
  await expect(help).toContainText('Mets cette adresse en favori');
  await expect(help).toContainText('ni le code collé, ni les toggles');
});

test('l’aide décrit l’import d’un dossier : son format, le « téléversement » que font confirmer Chrome et Edge, et une paire absente lue comme un écart tiers', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: 'Importer un dossier' })).toBeVisible();
  await expect(help).toContainText('« Importer un dossier… », sous la liste des sources');
  await expect(help).toContainText('un sous-dossier par source, qui donne son nom à la source');
  await expect(help).toContainText('1-avant.cbl, 2-apres.cbl, 3-avant.cbl, 4-apres.cbl…');
  await expect(help).toContainText("Chaque Avant suivi de l'Après du numéro suivant forme un change set");
  await expect(help).toContainText('Chrome et Edge font confirmer un « téléversement » : ce n\'en est pas un, rien ne quitte le navigateur');
  await expect(help).toContainText('une paire absente du dossier');
  await expect(help).toContainText('se lit comme un écart tiers');
});

test('l’aide décrit la source créée et la source supprimée d’un dossier importé, et leurs deux limites', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Un Après seul, en tête de chaîne, est une source créée par le Work Item : son Avant 1 est vide.');
  await expect(help).toContainText('Un Avant seul, en fin de chaîne, est une source supprimée : son Après est vide');
  await expect(help).toContainText("un Après que l'outil d'export n'a pas pu lire, en fin de chaîne, se lit comme une suppression de la source");
  await expect(help).toContainText("une suppression suivie d'une recréation se lit comme une seule paire");
});

test('l’aide décrit le décodage d’un dossier importé : de l’UTF-8, un BOM accepté, et un état illisible laissé à coller, que le résumé nomme', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Les états se lisent en UTF-8, un BOM en tête accepté.');
  await expect(help).toContainText("Un état qui n'est pas de l'UTF-8 valide n'est pas importé");
  await expect(help).toContainText('il reste à coller depuis la frise, et le résumé le nomme');
});

test('l’aide décrit les garde-fous de l’import : la confirmation, « Import en cours… », un seul import à la fois, le résumé et son « Annuler »', async ({
  app,
  page,
}) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Si du texte est déjà en place, une confirmation précède la lecture du dossier');
  await expect(help).toContainText('« Import en cours… »');
  await expect(help).toContainText('un seul import se fait à la fois');
  await expect(help).toContainText('un résumé, sous la liste des sources, donne le nombre de sources et de change sets importés');
  await expect(help).toContainText('Il reste affiché quand tu choisis une source ou une étape');
  await expect(help).toContainText("son « Annuler » rétablit la session d'avant l'import");
});

test('l’aide décrit le dépôt d’un dossier depuis l’Explorateur, n’importe où sur la page, qui évite le « téléversement »', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText("Pour l'éviter, glisse le dossier depuis l'Explorateur et dépose-le n'importe où sur la page, même sur une zone de collage : c'est le même import.");
});

test('l’aide emploie le vocabulaire du glossaire, jamais les mots qu’il écarte', async ({ app, page }) => {
  await app.open();

  const help = (await (await openHelp(page)).textContent()) ?? '';

  expect(AVOIDED).toContain('livraison');
  for (const word of AVOIDED) {
    // Le mot entier, au singulier ou au pluriel : « fichier » ou « fichiers », mais pas « livré » pour « livraison ».
    expect(help, `« ${word} »`).not.toMatch(new RegExp(`(?<!\\p{L})${word}s?(?!\\p{L})`, 'iu'));
  }
});

test('l’aide ne contient aucun lien : elle ne charge rien et n’envoie nulle part', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('link')).toHaveCount(0);
});

test('Échap ferme l’aide sans désélectionner la différence du diff net', async ({ app, page }) => {
  await app.open();
  await app.pasteChangeSet(PGM0, text(replaceLine(14, "              MOVE 'E010' TO WS-ERR")));
  await app.line("MOVE 'E010' TO WS-ERR").click();
  await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
  const help = await openHelp(page);

  await page.keyboard.press('Escape');

  await expect(help).toBeHidden();
  await expect(app.difference(1)).toHaveAttribute('aria-current', 'true');
});

test('l’aide décrit la mise en évidence au clic : ce qui est un mot, le ruban, la ligne d’état, l’effacement', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: 'Mettre un mot en évidence' })).toBeVisible();
  await expect(help).toContainText('Un clic sur un mot du code allume toutes ses occurrences dans la source, des deux côtés');
  await expect(help).toContainText('une variable hôte :WS-CPT compte comme WS-CPT');
  await expect(help).toContainText("Un littéral, un commentaire, un nombre ou un blanc n'allume rien");
  await expect(help).toContainText('un repère gris sur le ruban');
  await expect(help).toContainText('« WS-CPT : 12 occurrences, dont 3 repliées »');
  await expect(help).toContainText("un clic hors de tout mot ou Échap l'efface");
});

test('l’aide décrit la mise en évidence d’une sélection et le double-clic', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help).toContainText('Sélectionner du texte dans une ligne du code allume aussi, après un court délai, toutes ses occurrences');
  await expect(help).toContainText("même à l'intérieur d'un mot plus long, d'un littéral ou d'un commentaire");
  await expect(help).toContainText('tenir sur une ligne, compter de 2 à 200 caractères et ne pas être faite que de blancs');
  await expect(help).toContainText('« « appel » : 5 occurrences »');
  await expect(help).toContainText('Tant qu\'elle est active, elle remplace la mise en évidence du mot cliqué');
  await expect(help).toContainText('Un double-clic sélectionne le mot COBOL entier, tirets et marqueurs :XXXXXX: compris');
});

test('l’aide décrit F7 et ⇧F7 : d’une occurrence à l’autre, le bouclage, « 4 sur 12 », et quand ils ne font rien', async ({ app, page }) => {
  await app.open();

  const help = await openHelp(page);

  await expect(help.getByRole('heading', { name: "Passer d'une occurrence à l'autre" })).toBeVisible();
  await expect(help).toContainText("F7 et ⇧F7 amènent à l'occurrence suivante ou précédente de la mise en évidence");
  await expect(help).toContainText('ils partent du mot cliqué ou du texte sélectionné');
  await expect(help).toContainText('« WS-CPT : 4 sur 12 »');
  await expect(help).toContainText('après la dernière occurrence, F7 revient à la première');
  await expect(help).toContainText('Sans mise en évidence, ou pendant une saisie, F7 ne fait rien');
});
