<!--
  L'aide intégrée, ouverte depuis le haut du panneau : une fenêtre modale courte, en français, avec le vocabulaire
  du glossaire, sans aucune ressource externe. Échap ou « Fermer » la ferment, et le focus revient au
  bouton « Aide ».
-->
<script lang="ts">
  const id = $props.id();
  let dialog = $state<HTMLDialogElement>();
</script>

<button type="button" aria-haspopup="dialog" onclick={() => dialog?.showModal()}>
  <span aria-hidden="true">?</span> Aide
</button>

<dialog bind:this={dialog} aria-labelledby="{id}-title">
  <header>
    <h2 id="{id}-title">Aide</h2>
    <button type="button" onclick={() => dialog?.close()}>Fermer</button>
  </header>

  <p>
    NetDiff montre le diff net d'un Work Item sur une source : son travail comme s'il avait été livré en une seule
    fois, après acceptation de tout le travail tiers.
  </p>

  <h3>Quand l'utiliser</h3>
  <p>
    Dans RTC, depuis le Change Summary du Work Item, l'ouverture d'une source affiche
    « Unable to Open Incomplete Aggregate Change » (CRRTC5062W) : ses change sets sont séparés par le travail
    d'autres Work Items. C'est un cas pour NetDiff. Pour les autres sources, le comparateur RDz suffit.
  </p>

  <h3>Comment coller</h3>
  <ol>
    <li>
      Ouvre chaque change set du Work Item dans le détail, et colle-les dans l'ordre de la colonne
      « Date Modified », du plus ancien au plus récent.
    </li>
    <li>
      Pour chaque change set, colle l'Avant puis l'Après de la source : clique dans un volet du comparateur
      RDz, copie-le en entier (Ctrl+A, Ctrl+C), puis colle-le dans NetDiff (Ctrl+V). Dans le comparateur RDz,
      l'Après est à gauche et l'Avant à droite.
    </li>
    <li>
      Colle toujours l'Après d'un change set et l'Avant du suivant, même s'ils semblent identiques : NetDiff les
      compare et affiche « connectés » quand l'écart tiers est vide.
    </li>
  </ol>

  <h3>Importer un dossier</h3>
  <p>
    Plutôt que de coller chaque texte, « Importer un dossier… », sous la liste des sources, lit un dossier
    préparé sur ce poste, à la main ou par un outil d'export : un sous-dossier par source, qui donne son nom à la
    source, en majuscules. Chaque sous-dossier contient les états de sa chaîne, numérotés dans l'ordre :
    1-avant.cbl, 2-apres.cbl, 3-avant.cbl, 4-apres.cbl… L'extension et la casse sont libres, et le numéro, de 1 à
    999, se lit comme un nombre : 10 vient après 9, et 007 est 7. Chaque Avant suivi de l'Après du numéro suivant
    forme un change set ; l'Avant d'un change set peut différer de l'Après du précédent : c'est l'écart tiers.
  </p>
  <p>
    Un Après seul, en tête de chaîne, est une source créée par le Work Item : son Avant 1 est vide. Un Avant
    seul, en fin de chaîne, est une source supprimée : son Après est vide, et le diff net montre toutes les
    lignes de la base reconstituée comme supprimées.
  </p>
  <p>
    Un trou dans la numérotation, au milieu de la chaîne ou avant le premier numéro, est un état manquant, car la
    numérotation commence à 1 : il prend le côté qui suit celui de l'état précédent (un Après après un Avant, un Avant
    après un Après, un Avant pour le numéro 1), et forme sa paire comme les autres. La source s'ouvre alors sur la note
    de chaîne incomplète : le diff net s'arrête au dernier change set complet. Colle l'état manquant par un clic sur son
    point « à coller », dans la frise, et le diff net se complète. Le résumé nomme chaque état manquant, par source et
    par numéro.
  </p>
  <p>
    L'import remplace toute la session. Les sources se rangent par ordre alphabétique, la première s'affiche, et
    toutes sont à l'étape « Diff net ». Chaque état de la frise affiche son nom dans le dossier, par exemple
    3-avant.cbl. Un état de 0 octet est un état vide.
  </p>
  <p>
    Les états se lisent en UTF-8, un BOM en tête accepté. Un état qui n'est pas de l'UTF-8 valide n'est pas importé,
    plutôt que d'afficher des caractères remplacés qui feraient des différences fantômes : il reste à coller depuis
    la frise, et le résumé le nomme. Les autres états de sa source sont importés.
  </p>
  <p>
    Si du texte est déjà en place, une confirmation précède la lecture du dossier ; sur une session vide, il n'y en
    a pas. Pendant la lecture, la ligne de statut, en bas du diff, dit « Import en cours… », et un seul import se
    fait à la fois : un second, lancé pendant la lecture, est refusé. Une fois la session remplacée, un résumé, sous
    la liste des sources, donne le nombre de sources et de change sets importés. Il reste affiché quand tu choisis
    une source ou une étape, et se ferme dès que tu modifies la session, ou par sa ✕. Tant qu'il est là, son
    « Annuler » rétablit la session d'avant l'import, avec la source qui était affichée.
  </p>
  <p>
    Un dossier un peu sale s'importe quand même. Ce qui ne suit pas le format est ignoré : un autre nom qu'un
    état, dont un numéro hors de 1 à 999 (une date par exemple), ce qui est rangé plus profond qu'un sous-dossier
    de source, ou posé à la racine du dossier ; le résumé en donne le nombre. Un sous-dossier sans état est écarté, comme le second, par ordre alphabétique, de deux
    sous-dossiers dont les noms ne diffèrent que par la casse : le résumé les nomme. Un dossier qui ne donne
    aucune source, celui qui contient le dossier des sources par exemple, est refusé, sans confirmation : la
    ligne de statut rappelle la disposition attendue, et rien ne change, ni la session, ni le résumé du dernier
    import.
  </p>
  <p>
    À la sélection du dossier, Chrome et Edge font confirmer un « téléversement » : ce n'en est pas un, rien ne
    quitte le navigateur, qui lit le dossier sur ce poste. Pour l'éviter, glisse le dossier depuis l'Explorateur et
    dépose-le n'importe où sur la page, même sur une zone de collage : c'est le même import.
  </p>
  <p>
    Sur une chaîne importée, les noms disent lequel est l'Avant : « Avant et Après inversés ? » ne s'affiche pas, et
    un Avant qui ressemble trop peu à l'Après précédent signale qu'un change set manque peut-être. Un change set dont
    l'Avant et l'Après sont identiques reste dans la chaîne, avec la note « Avant et Après identiques », sans point
    orange : une source dont tous les change sets sont ainsi s'affiche avec +0 −0. Les autres alertes restent. Un état
    remplacé par un collage retrouve les alertes d'un texte collé.
  </p>
  <p>
    NetDiff ne sait que ce que disent ces noms : une paire absente du dossier, par exemple une modification que
    l'outil d'export n'a pas pu écrire, se lit comme un écart tiers, et son travail n'apparaît pas dans le diff
    net. De même, un Après que l'outil d'export n'a pas pu lire, en fin de chaîne, se lit comme une suppression
    de la source, et une suppression suivie d'une recréation se lit comme une seule paire.
  </p>

  <h3>Le panneau et le diff net</h3>
  <p>
    Le panneau de gauche gère les sources : en haut, la liste des sources du Work Item ; dessous, la frise de
    la chaîne de la source affichée, à lire de haut en bas, puis la carte de
    l'étape en cours, où coller le texte demandé. Un clic sur un point de la frise rouvre son étape, pour voir,
    remplacer ou vider son texte. À l'étape « Diff net », le panneau montre toutes les alertes de la source,
    avec leurs boutons de correction.
  </p>
  <p>
    Chaque ligne de la liste donne le nom d'une source, les lignes ajoutées et supprimées par son diff net
    (+12 −3), son nombre de chevauchements (◆) et un point orange marqué « ! » s'il reste une alerte sur sa
    chaîne. Un clic sur une ligne affiche sa source, à l'étape où tu l'avais laissée. « + Source », sous la liste,
    en ajoute une. La ✕ qui apparaît au survol d'une ligne, ou quand le clavier y est, retire sa source ;
    « Annuler » la rétablit avec sa chaîne.
  </p>
  <p>
    Le diff net reste affiché à droite pendant la saisie. Il se met à jour dès qu'un change set est complet,
    qu'un texte est remplacé ou qu'un toggle bascule ; un Avant collé seul ne le redessine pas.
  </p>
  <p>
    Le bouton « Replier le panneau », en bas du panneau, le réduit à une bande étroite qui garde le nom de la
    source affichée : le diff net prend toute la largeur, de quoi lire le côte à côte sur un écran étroit. Le
    bouton » de la bande rouvre le panneau tel qu'il était. NetDiff s'ouvre toujours avec le panneau déplié.
  </p>

  <h3>Naviguer dans le diff</h3>
  <p>
    À droite de la barre d'outils du diff, les boutons ↑ et ↓ passent à la différence précédente ou suivante, comme
    P et N, ou Ctrl+, et Ctrl+. : l'infobulle de chaque bouton rappelle son raccourci. À côté, « Différence 3 sur 12 »
    dit où tu en es, « 12 différences » quand aucune n'est sélectionnée. Après la dernière différence, la navigation
    revient à la première, et le signale. Si la source a des chevauchements, un second groupe ↑ ↓ les parcourt,
    bandeaux compris, comme ⇧C et C. Échap désélectionne.
  </p>

  <h3>L'outline</h3>
  <p>
    La colonne « Outline », à droite du diff net, liste dans l'ordre du texte les divisions, les sections et les
    paragraphes d'un côté du diff net, comme la vue Outline de RDz : toutes les sections, celles de l'ENVIRONMENT et
    de la DATA DIVISION comprises, les DECLARATIVES avec leurs sections, et les paragraphes de la PROCEDURE DIVISION,
    sous leur section ou sous leur division. Une copy sans division montre ses sections et ses paragraphes au premier
    niveau. Les articles de données, les COPY, PROGRAM-ID, FILE-CONTROL et les autres paragraphes des deux premières
    divisions n'y sont pas. Chaque nom est écrit comme dans la source, jusqu'au mot DIVISION ou SECTION.
  </p>
  <p>
    L'outline montre un côté à la fois, l'Après à l'ouverture. Un clic dans le code de la colonne de gauche montre
    l'outline de la base reconstituée, un clic dans celle de droite l'outline de l'Après ; la bascule Base / Après de
    son en-tête fait de même. En vue unifiée, une ligne de la base montre la base, une ligne de l'Après l'Après, et une
    ligne inchangée garde le côté affiché. En vue côte à côte, un clic sur la case vide d'une rangée, en face d'un ajout
    ou d'une suppression, montre le côté de cette case. Le côté est gardé d'une source à l'autre et d'une vue à
    l'autre, comme le choix de la vue, mais pas d'une ouverture de NetDiff à l'autre.
  </p>
  <p>
    Un nœud s'étend de son en-tête jusqu'à l'en-tête suivant (paragraphe, section ou division), ou jusqu'à la fin de
    la source : les commentaires placés juste au-dessus d'un en-tête appartiennent au nœud qui précède. Les lignes qui
    précèdent le premier en-tête ne sont dans aucun nœud.
  </p>
  <p>
    Chaque nœud porte un repère du diff net, à droite de son nom, de la couleur des repères du ruban, et que son
    infobulle nomme : ajouté, son nom n'existe que dans l'Après ; supprimé, il n'existe que dans la base reconstituée ;
    modifié, il existe des deux côtés et le diff net touche ses lignes du côté affiché. Un nœud est reconnu d'un côté à
    l'autre par son nom, casse ignorée, celui d'un paragraphe qualifié par sa section, comme dans le comparateur
    d'Eclipse ; deux nœuds de même nom sous le même parent se reconnaissent dans leur ordre. Un paragraphe renommé
    apparaît donc supprimé sous son ancien nom, dans l'outline de la base, et ajouté sous le nouveau, dans celle de
    l'Après : pense à vérifier les PERFORM qui l'appellent. Un paragraphe déplacé apparaît modifié des deux côtés.
  </p>
  <p>
    Le repère se pose sur le nœud le plus profond qui contient chaque ligne touchée, avec la portée ci-dessus : la
    seule modification de la boîte de commentaires d'un paragraphe marque le paragraphe qui précède. Une différence
    qui n'a aucune ligne du côté affiché marque le nœud de la ligne juste au-dessus de l'endroit où manquent ses
    lignes. Chaque parent d'un nœud marqué est marqué modifié, sauf s'il est lui-même ajouté ou supprimé : une division
    ou une section montre ainsi qu'elle contient du travail. Un losange orange marque le nœud qui contient un
    chevauchement, bandeaux compris, et ses parents. Les repères suivent le diff net affiché, « Ignorer les espaces »
    et « Ignorer la casse » compris.
  </p>
  <p>
    L'outline met en évidence le nœud où tu es : le plus profond qui contient la ligne cliquée, le paragraphe plutôt
    que sa section, la WORKING-STORAGE SECTION pour une ligne de ses données. Dans une différence, c'est le nœud de la
    ligne cliquée ; pour une case vide, celui de la ligne juste au-dessus de l'endroit où manquent les lignes ; avant le
    premier en-tête, aucun. Le nœud mis en évidence défile dans l'outline pour rester visible. Faire défiler le diff ne
    le déplace pas, et passer d'une vue à l'autre le garde.
  </p>
  <p>
    L'outline suit aussi la navigation, sans changer de côté : N et P, un clic sur le ruban ou sur le numéro d'une
    ligne d'une différence, C et ⇧C, un clic sur le repère d'un chevauchement ou sur la barre de son bandeau mettent
    en évidence le nœud de la différence ou du chevauchement sélectionné, celui de sa première ligne du côté affiché
    ou, s'il n'en a aucune de ce côté, celui de la ligne juste au-dessus de l'endroit où manquent ses lignes ; F7 et
    ⇧F7, celui de l'occurrence atteinte. Seuls un clic dans le code et la bascule Base / Après changent de côté. Un
    nouveau diff net, après un toggle ou un collage, efface la mise en évidence ; de retour sur une source, l'outline
    met en évidence le nœud de sa différence ou de son chevauchement encore sélectionné. Après un saut vers un nom de
    l'outline, N et P partent de la différence sélectionnée s'il y en a une, sinon de l'écran.
  </p>
  <p>
    Un clic sur un nom amène son en-tête, du côté affiché, à 40 px du haut du diff, ou aussi près que possible en fin
    de source, en dépliant au besoin la zone repliée qui le cache, et l'encadre un court instant : depuis l'outline de
    la base, c'est la ligne de la base, même l'en-tête d'un paragraphe supprimé. La différence sélectionnée et la mise
    en évidence des occurrences restent ce qu'elles étaient. Le nœud cliqué devient le nœud mis en évidence. Ctrl+F
    trouve aussi les noms de l'outline.
  </p>
  <p>
    Le triangle ▾ d'une division ou d'une section la réduit d'un clic, comme dans RDz, et ▸ la développe : ses
    nœuds disparaissent de l'outline, et Ctrl+F ne les trouve plus. L'outline est toute développée à chaque nouveau
    diff net, et quand tu passes à l'autre côté ou à une autre source ; ce que tu as réduit n'est retenu nulle part.
    Le nœud mis en évidence développe ses parents réduits, comme « Lier à l'éditeur » dans RDz.
  </p>
  <p>
    Au clavier, Tab mène à l'outline, sur le nœud mis en évidence, ou à défaut sur le premier. ↑ et ↓ passent d'un
    nœud à l'autre, → développe un nœud ou va à son premier enfant, ← le réduit ou va à son parent, Début et Fin
    vont au premier et au dernier nœud. Entrée saute au nœud, le focus restant dans l'outline. Taper une lettre n'y
    cherche pas de nom : les raccourcis du diff (N, P, C, F7, Échap) y gardent leur effet.
  </p>
  <p>
    Le bouton « Replier l'outline », en bas de sa colonne, la réduit à une bande étroite qui garde, écrit de haut en
    bas, le nom du nœud mis en évidence : le diff net prend la largeur libérée. Repliée, l'outline suit toujours
    l'endroit où tu es, et la bande change de nom avec lui. Le bouton de la bande la rouvre ; replier ou rouvrir
    l'outline ne change ni le côté affiché, ni le nœud mis en évidence. Replie aussi le panneau pour donner toute la
    largeur au diff. NetDiff s'ouvre toujours avec l'outline ouverte.
  </p>

  <h3>Ce qu'aucun contrôle ne détecte</h3>
  <p>
    Un change set oublié est compté comme écart tiers : son travail passe pour celui d'un autre Work Item et
    n'apparaît pas dans le diff net. Vérifie que tu as collé tous les change sets de la source.
  </p>

  <h3>Guides d'indentation</h3>
  <p>
    De petites barres verticales, tous les 3 caractères à partir de la Colonne B (colonnes 12, 15, 18…), aident à
    suivre les niveaux d'imbrication, d'un IF à son END-IF. Elles se dessinent seulement dans les blancs en tête de
    ligne, à gauche du premier caractère des colonnes 8 à 72 : la colonne 7 ne compte pas, et les lignes D et les
    commentaires ont leurs guides comme les autres. Une ligne blanche prend l'indentation de la plus indentée de ses
    voisines, pour que les lignes aérées restent reliées. Les traits des colonnes 8, 12 et 72 restent sur toute la
    hauteur.
  </p>
  <p>
    Le bouton ⚙, en haut du panneau, règle leur pas (de 1 à 12 caractères) et la colonne du premier guide (de 8 à
    72), ou les retire avec « Aucun guide ». Le diff affiché se redessine aussitôt. Une valeur hors de ces bornes est
    refusée, et l'ancienne gardée.
  </p>

  <h3>Retrouver ses réglages</h3>
  <p>
    Le réglage des guides et le thème s'écrivent dans l'adresse de la page, après le « # », par exemple
    #guides=8,4&theme=clair. Mets cette adresse en favori pour les retrouver à chaque ouverture. Aux réglages par
    défaut, l'adresse n'a rien après le « # ». Rien d'autre n'y va : ni le code collé, ni les toggles « Ignorer les
    espaces » et « Ignorer la casse », désactivés à chaque ouverture.
  </p>

  <h3>Mettre un mot en évidence</h3>
  <p>
    Un clic sur un mot du code allume toutes ses occurrences dans la source, des deux côtés : un mot réservé, comme
    SET, ou un nom de donnée, de paragraphe ou de section, tirets et marqueurs :XXXXXX: compris. La casse ne compte
    pas, une variable hôte :WS-CPT compte comme WS-CPT, et un paragraphe allume sa définition et ses PERFORM. Un
    littéral, un commentaire, un nombre ou un blanc n'allume rien.
  </p>
  <p>
    Les occurrences ont un fond gris, encadré en thème sombre, et chacune un repère gris sur le ruban, à droite de l'ascenseur : un clic sur
    un repère y amène le diff, en dépliant au besoin la zone repliée. La ligne d'état en donne le nombre, chaque ligne
    inchangée comptant une fois : « WS-CPT : 12 occurrences, dont 3 repliées ». Un clic sur un autre mot remplace la
    mise en évidence ; un clic hors de tout mot ou Échap l'efface.
  </p>
  <p>
    Sélectionner du texte dans une ligne du code allume aussi, après un court délai, toutes ses occurrences dans la
    source, des deux côtés, même à l'intérieur d'un mot plus long, d'un littéral ou d'un commentaire, sans tenir
    compte de la casse. La sélection doit tenir sur une ligne, compter de 2 à 200 caractères et ne pas être faite que
    de blancs. Elle s'affiche comme un clic, et la ligne d'état dit par exemple « « appel » : 5 occurrences ». Tant
    qu'elle est active, elle remplace la mise en évidence du mot cliqué ; vidée, elle lui rend la main. Un double-clic
    sélectionne le mot COBOL entier, tirets et marqueurs :XXXXXX: compris (WS-NB-APPELS, et non WS), et en allume
    ainsi les occurrences.
  </p>

  <h3>Passer d'une occurrence à l'autre</h3>
  <p>
    F7 et ⇧F7 amènent à l'occurrence suivante ou précédente de la mise en évidence, qu'elle vienne d'un clic ou d'une
    sélection, dans l'ordre du document, en dépliant au besoin la zone repliée : ils partent du mot cliqué ou du texte
    sélectionné, ou de l'occurrence choisie sur le ruban. Pendant ce parcours, la ligne d'état dit où tu en es :
    « WS-CPT : 4 sur 12 ». Comme pour les différences, après la dernière occurrence, F7 revient à la première, et le
    signale ; ⇧F7 fait de même dans l'autre sens. Sans mise en évidence, ou pendant une saisie, F7 ne fait rien.
  </p>

  <h3>Confidentialité</h3>
  <p>
    Rien ne quitte le navigateur : le diff net est calculé sur ce poste, et la page n'envoie rien. Et rien n'est
    conservé : fermer l'onglet efface tout, et NetDiff prévient avant.
  </p>
</dialog>

<style>
  button {
    padding: 0.2rem 0.7rem;
    font: inherit;
    color: inherit;
    cursor: pointer;
    background: var(--panel-2);
    border: 1px solid var(--border);
    border-radius: 6px;
  }

  dialog {
    box-sizing: border-box;
    width: min(640px, 94vw);
    max-height: 88vh;
    padding: 1rem 1.25rem;
    overflow: auto;
    color: var(--text);
    background: var(--bg);
    border: 1px solid var(--border);
    border-radius: 10px;
  }

  dialog::backdrop {
    background: var(--backdrop);
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  h2 {
    margin: 0;
    font-size: 16px;
  }

  h3 {
    margin: 1rem 0 0.25rem;
    font-size: 14px;
  }

  p,
  ol {
    margin: 0.5rem 0;
    line-height: 1.45;
  }

  ol {
    padding-left: 1.5rem;
  }

  li + li {
    margin-top: 0.35rem;
  }
</style>
