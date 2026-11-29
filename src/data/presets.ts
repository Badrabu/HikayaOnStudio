import {
  STYLE_LOCK,
  type ParablePreset,
  type ParableStoryboard,
} from '../types/storyboard';

export const HERO_ARTWORK_URL =
  '/src/assets/images/hero_two_gardens_twilight_1795748905092.jpg';
export const GATE_ARTWORK_URL =
  '/src/assets/images/scene_arrogant_gate_1795748909477.jpg';
export const TEMPEST_ARTWORK_URL =
  '/src/assets/images/scene_night_tempest_1795748909356.jpg';
export const DAWN_ARTWORK_URL =
  '/src/assets/images/scene_dawn_ruins_1795748909355.jpg';

export const PARABLE_PRESETS: ParablePreset[] = [
  {
    id: 'people-of-the-cave',
    title_en: 'The People of the Cave',
    title_ar: 'أَصْحَابُ الكَهْفِ',
    source: 'Surah Al-Kahf (18:9–26)',
    category: 'Quranic Parable',
    recommendedPacing: 'epic',
    summary:
      'Faithful youths flee a tyrannical city into a sunlit mountain cavern, sleep untouched across three centuries, and awaken to a transformed world.',
    prompt:
      'The Quranic multi-act story of the People of the Cave (Ashab al-Kahf) from Surah Al-Kahf (18:9-26): In a city ruled by a tyrant king who enforces idol worship, a small band of faithful youths refuse to compromise their belief in the One God. Summoned before the court, they stand firm and then slip away at twilight toward a distant mountain cavern accompanied by their loyal dog stretching its paws across the threshold. Inside the spacious hollow, God seals their ears in deep peaceful sleep while the sun inclines to the right at dawn and to the left at dusk, turning them gently across three hundred and nine lunar years. When they finally awaken thinking only a day or part of a day has passed, they send one youth quietly into the city with an ancient silver coin to buy pure food—only for the coin to reveal three centuries have elapsed, transforming the city into believers and showing humanity that God’s promise is true.',
  },
  {
    id: 'two-gardens',
    title_en: 'The Owners of the Two Gardens',
    title_ar: 'صَاحِبُ الجَنَّتَيْنِ',
    source: 'Surah Al-Kahf (18:32–44)',
    category: 'Quranic Parable',
    recommendedPacing: 'short',
    summary:
      'A wealthy orchard owner mistakes abundance for permanence, until one silent night reveals who truly holds the earth.',
    prompt:
      'The Quranic parable of the Owners of the Two Gardens from Surah Al-Kahf (18:32-44): two lush vineyards surrounded by date palms with a flowing river between them, the boastful owner claiming his garden will never perish, his humble companion advising gratitude and saying Ma sha Allah, and the overnight calamity that leaves the trellises collapsed by dawn.',
  },
  {
    id: 'people-of-the-garden',
    title_en: 'The Orchard Owners at Dawn',
    title_ar: 'أَصْحَابُ الجَنَّةِ',
    source: 'Surah Al-Qalam (68:17–33)',
    category: 'Quranic Parable',
    summary:
      'Brothers whisper a vow to harvest their father’s orchard before sunrise so no poor traveler may share its fruit.',
    prompt:
      'The Quranic parable of the People of the Garden (Ashab al-Jannah) from Surah Al-Qalam (68:17-33): heirs of a generous father conspiring in whispers to reap the orchard at early dawn before the needy arrive, forgetting to say In sha Allah, only to find the land turned dark and barren overnight and awakening to repentance.',
  },
  {
    id: 'three-in-cave',
    title_en: 'Three Travelers Sealed in Stone',
    title_ar: 'أَصْحَابُ الغَارِ الثَّلَاثَةُ',
    source: 'Sahih al-Bukhari & Sahih Muslim',
    category: 'Prophetic Parable',
    summary:
      'A fallen boulder traps three ordinary travelers inside a mountain cave—and only three unseen deeds of sincerity can move the rock.',
    prompt:
      'The Prophetic parable of the Three Men Trapped in the Cave (Sahih al-Bukhari): heavy rain drives three travelers into a mountain cave where a massive boulder rolls down and seals the entrance. Each calls upon God through one purely sincere deed done in secret—honoring elderly parents before sleep, restraining oneself from wrongdoing out of awe, and preserving an absent laborer’s wage until it grew into herds—moving the stone step by step until light breaks through.',
  },
  {
    id: 'secret-charity',
    title_en: 'The Charity Given in the Dark',
    title_ar: 'المُتَصَدِّقُ فِي السِّرِّ',
    source: 'Sahih al-Bukhari (1421)',
    category: 'Prophetic Parable',
    summary:
      'A man resolves to give charity unseen through three consecutive nights, only to discover each hidden gift reached the exact heart it was meant to change.',
    prompt:
      'The Prophetic parable of the Man Who Gave Charity in Secret (Sahih al-Bukhari): a generous man walks out under cover of night to give hidden charity, unknowingly placing it in the hands of a thief, then a wealthy person, then an outcast. Though townspeople mock his misdirected gifts, he is comforted that his sincerity was accepted and each gift might awaken restraint, generosity, and dignity.',
  },
  {
    id: 'good-tree',
    title_en: 'Roots in Earth, Branches in Sky',
    title_ar: 'مَثَلُ الكَلِمَةِ الطَّيِّبَةِ',
    source: 'Surah Ibrahim (14:24–27)',
    category: 'Quranic Parable',
    summary:
      'A contemplative visual essay contrasting a deeply rooted palm that bears fruit in every season with a shallow vine swept away by dry wind.',
    prompt:
      'The Quranic parable of the Good Word and the Good Tree from Surah Ibrahim (14:24-27): contrasting a noble, enduring palm tree whose roots grip deep subterranean springs and whose canopy reaches the twilight sky yielding fruit across every season, against an uprooted bitter vine on bare desert stone with no stability.',
  },
  {
    id: 'ship-two-decks',
    title_en: 'The Vessel of Two Decks',
    title_ar: 'مَثَلُ السَّفِينَةِ',
    source: 'Sahih al-Bukhari (2493)',
    category: 'Prophetic Parable',
    summary:
      'Voyagers draw lots aboard a wooden vessel—when those below consider piercing the hull for water, the fate of every lantern aboard hangs on shared stewardship.',
    prompt:
      'The Prophetic parable of the Ship with Two Decks (Sahih al-Bukhari): passengers sailing across open water divide between the upper and lower decks. Those below grow weary of climbing for water and consider boring a hole in their own section of the wooden hull; if those above stay silent, all perish together, and if they gently intervene, the entire vessel reaches safe harbor.',
  },
];

export const INITIAL_STORYBOARD: ParableStoryboard = {
  id: 'sb_two_gardens_16_scenes',
  title_en: 'The Orchard That Vanished Before Dawn',
  title_ar: 'الجَنَّتَانِ اللَّتَانِ طُوِيَتَا قَبْلَ الفَجْرِ',
  source_reference: 'Surah Al-Kahf (18:32–44)',
  pacing_mode: 'short',
  hook_strategy:
    'Opens on a motionless wooden waterwheel over cracked sandstone at dawn, sparking immediate intrigue before rewinding to the terraced gardens at peak harvest.',
  moral_reflection_en:
    'No garden belongs to us forever; only gratitude and quiet righteous deeds outlast the night.',
  moral_reflection_ar:
    'لَا تَدُومُ جَنَّةٌ لِصَاحِبِهَا أَبَدًا؛ بَلِ الشُّكْرُ وَالبَاقِيَاتُ الصَّالِحَاتُ وَحْدَهَا تَبْقَى بَعْدَ انْقِضَاءِ اللَّيْلِ.',
  youtube_titles_en: [
    'The Garden He Swore Would Never Fall — Surah Al-Kahf',
    'How One Silent Night Emptied the Richest Valley',
    'The Two Gardens of Al-Kahf: An Animated Parable',
  ],
  youtube_titles_ar: [
    'الجَنَّةُ الَّتِي ظَنَّ أَنَّهَا لَنْ تَبِيدَ أَبَدًا — سُورَةُ الكَهْفِ',
    'كَيْفَ طَوَتْ لَيْلَةٌ وَاحِدَةٌ أَغْنَى وَادٍ فِي الأَرْضِ',
    'صَاحِبُ الجَنَّتَيْنِ: حِكَايَةٌ مُصَوَّرَةٌ مِنْ سُورَةِ الكَهْفِ',
  ],
  shorts_scene_range: {
    start_scene: 12,
    end_scene: 15,
    rationale:
      'Scenes 12 through 15 compress the turning storm, overnight decree, collapsed trellises, and upturned empty hands into a tight 38-second vertical Short with a seamless loop back to the twilight hush.',
    loop_bridge_en:
      'Scene 15 ends on "…before one quiet twilight closes," flowing directly into Scene 12’s opening: "Then lapis twilight settled over the valley without a sound."',
    loop_bridge_ar:
      'يَخْتِمُ المَشْهَدُ الخَامِسَ عَشَرَ بِقَوْلِهِ «…قَبْلَ أَنْ يُطْبِقَ شَفَقٌ هَادِئٌ» لِيَتَّصِلَ مُبَاشَرَةً بِبِدَايَةِ المَشْهَدِ الثَّانِي عَشَرَ: «ثُمَّ هَبَطَ شَفَقٌ لَازَوَرْدِيٌّ عَلَى الوَادِي بِصَمْتٍ تَامٍّ».',
  },
  story_bible: {
    series_art_style: STYLE_LOCK,
    characters: [
      {
        id: 'char_01_wealthy_owner_silhouette',
        name: 'The Wealthy Orchard Owner (Silhouette & Hands)',
        subject_type: 'human_silhouette',
        visual_traits:
          'Dignified ordinary parable figure framed exclusively as tall draped dark-indigo and ochre woven robe silhouettes, elongated wall shadows, and dust-coated weathered hands—no facial depiction.',
        reference_prompt: `Symbolic character continuity study showing draped dark-indigo and ochre woven Levantine linen robe silhouette beside a carved sandstone pillar and weathered ordinary palms turning upward, no faces. ${STYLE_LOCK}`,
        anchor_filename: 'anchor_char_01_wealthy_owner_silhouette.png',
        reference_image_url: GATE_ARTWORK_URL,
      },
      {
        id: 'char_02_valley_flocks_birds',
        name: 'Terrace Doves & Orchard Wildlife',
        subject_type: 'animal_companion',
        visual_traits:
          'Soft cream-and-slate Levantine doves perched along carved sandstone aqueduct rims and lifting in quiet flocks above date-palm crowns as atmospheric transition cues.',
        reference_prompt: `Pair of cream-and-slate Levantine doves perched calmly along a carved terracotta sandstone aqueduct rim overlooking terraced vineyards and palm fronds at dusk. ${STYLE_LOCK}`,
        anchor_filename: 'anchor_char_02_terrace_doves.png',
      },
    ],
    key_locations: [
      {
        id: 'loc_01_twin_terraced_gardens',
        name: 'The Twin Terraced Vineyards & Silver River',
        architecture_and_palette:
          'Stepped terracotta sandstone garden terraces ringed by tall date palms, interwoven cedar grape trellises, and a clear stone-lined silver stream dividing the two valleys.',
        lighting_mood: 'Volumetric amber sunset warming into deep lapis twilight.',
        reference_prompt: `Wide establishing landmark reference of two lush ancient Levantine terraced vineyards ringed by date palms with a clear silver stone-lined river flowing down the center, carved sandstone aqueducts, no people. ${STYLE_LOCK}`,
        anchor_filename: 'anchor_loc_01_twin_terraced_gardens.png',
        reference_image_url: HERO_ARTWORK_URL,
      },
      {
        id: 'loc_02_carved_sandstone_gate',
        name: 'Carved Sandstone & Cedar Orchard Arch',
        architecture_and_palette:
          'Tall geometric carved terracotta sandstone archway with heavy weathered cedar doors, woven date baskets along stone steps, and burnished brass hanging lanterns.',
        lighting_mood: 'Burnished gold lantern glow against cool dusk stone shadows.',
        reference_prompt: `Architectural landmark reference of an ornate carved Levantine terracotta sandstone and cedar orchard archway with woven harvest baskets on sunlit steps and hanging brass lanterns, no faces. ${STYLE_LOCK}`,
        anchor_filename: 'anchor_loc_02_carved_sandstone_gate.png',
        reference_image_url: GATE_ARTWORK_URL,
      },
      {
        id: 'loc_03_dawn_waterwheel_ruins',
        name: 'Collapsed Trellises & Silent Waterwheel',
        architecture_and_palette:
          'Weathered timber waterwheel halted over a dry cracked terracotta irrigation channel, fallen cedar vine pergolas, and cool pale dawn mist rolling across the empty valley.',
        lighting_mood: 'Cool pale silver-gold sunrise mist after a lapis night storm.',
        reference_prompt: `Establishing landmark reference of a weathered wooden waterwheel halted over a cracked terracotta sandstone channel beside collapsed cedar vine trellises under cool pale dawn mist, no people. ${STYLE_LOCK}`,
        anchor_filename: 'anchor_loc_03_dawn_waterwheel_ruins.png',
        reference_image_url: DAWN_ARTWORK_URL,
      },
    ],
  },
  created_at: '2026-11-26T19:42:00.000Z',
  scenes: [
    {
      scene_number: 1,
      act: 'Hook',
      chapter_title: 'Act 1: The Silence & The Two Gardens',
      title_en: 'The Silent Waterwheel',
      title_ar: 'السَّاقِيَةُ الصَّامِتَةُ',
      duration_sec: 9,
      narration_en:
        'At dawn, a vast terraced valley lay flat in dust. Twelve hours earlier, its owner swore nothing could ever touch it.',
      narration_ar:
        'عِنْدَ الفَجْرِ، هَوَى وَادٍ فَسِيحٌ فَوْقَ التُّرَابِ صَامِتًا، بَعْدَ أَنْ أَقْسَمَ صَاحِبُهُ قَبْلَ سَاعَاتٍ أَنَّهُ لَنْ يَزُولَ.',
      camera_direction: 'Wide establishing frame over a dry sandstone channel and motionless wooden wheel.',
      sound_design: 'Hollow morning breeze brushing dry timber, single distant oud harmonic.',
      image_prompt: `Weathered wooden waterwheel halted above a cracked terracotta sandstone channel at pale dawn, collapsed cedar vine trellises fading into mist, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Gentle lateral pan across the still waterwheel as thin morning mist drifts slowly between broken cedar posts and dry leaves tremble in the breeze.',
      reverence_note: 'Landscape and symbolic wooden waterwheel only; no human or sacred figures.',
      artwork_url: DAWN_ARTWORK_URL,
    },
    {
      scene_number: 2,
      act: 'Setup',
      chapter_title: 'Act 1: The Silence & The Two Gardens',
      title_en: 'Two Valleys of Terraced Gold',
      title_ar: 'جَنَّتَانِ مِنْ خَيْرٍ وَافِرٍ',
      duration_sec: 9,
      narration_en:
        'Rewind to yesterday’s amber light. Two sprawling vineyards climbed terracotta hills, ringed by tall palms and stitched with golden grain.',
      narration_ar:
        'عُدْ إِلَى ضَوْءِ الأَمْسِ الدَّافِئِ؛ جَنَّتَانِ وَارِفَتَانِ مِنَ الأَعْنَابِ تَعْلُوَانِ مُدَرَّجَاتِ الحَجَرِ، حَفَّتْهُمَا نَخِيلٌ بَاسِقَاتٌ وَزَرْعٌ ذَهَبِيٌّ.',
      camera_direction: 'High crane reveal sweeping down sunlit stone terraces and lush vineyards.',
      sound_design: 'Soft rustle of swaying palm fronds, distant birdsong over terraced hills.',
      image_prompt: `Two lush ancient Levantine terraced vineyards surrounded by date palms and fields of golden grain, carved sandstone aqueducts catching sunset reflections, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow descending crane reveal as tall date palm fronds sway rhythmically in warm wind and shimmering ripples glide down stone irrigation channels.',
      reverence_note: 'Architectural and natural landscape panorama only; strictly symbolic.',
      artwork_url: HERO_ARTWORK_URL,
    },
    {
      scene_number: 3,
      act: 'Setup',
      chapter_title: 'Act 1: The Silence & The Two Gardens',
      title_en: 'The Silver Stream Between',
      title_ar: 'النَّهْرُ الجَارِي بَيْنَهُمَا',
      duration_sec: 9,
      narration_en:
        'Between both orchards ran a cold silver river that never thinned in summer. Every harvest returned full without losing one cluster.',
      narration_ar:
        'جَرَى بَيْنَ الجَنَّتَيْنِ نَهْرٌ فِضِّيٌّ عَذْبٌ لَا يَغِيضُ فِي الصَّيْفِ، فَتُؤْتِي كُلُّ جَنَّةٍ أُكُلَهَا كَامِلًا دُونَ نُقْصَانٍ.',
      camera_direction: 'Low water-level glide beneath overhanging grapevines heavy with dark fruit.',
      sound_design: 'Crisp river water flowing over smooth pebbles, warm afternoon breeze.',
      image_prompt: `Low-angle view along a clear stone-lined river winding between lush terraced grapevines heavy with ripe purple clusters, golden reflections dancing on water, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Smooth forward glide inches above flowing sparkling water while heavy grape clusters gently bob and sunlit water caustics shimmer across wet sandstone.',
      reverence_note: 'Water and vineyard flora only; strictly non-figural.',
    },
    {
      scene_number: 4,
      act: 'Setup',
      chapter_title: 'Act 1: The Silence & The Two Gardens',
      title_en: 'The Carved Sandstone Arch',
      title_ar: 'البَوَّابَةُ المَنْقُوشَةُ',
      duration_sec: 9,
      narration_en:
        'By the carved sandstone gate, baskets of pomegranates and dark dates crowded every step. Abundance flowed so smoothly that awe faded.',
      narration_ar:
        'عِنْدَ القَوْسِ الحَجَرِيِّ المَنْقُوشِ، تَكَدَّسَتْ سِلَالُ الرُّمَّانِ وَالتَّمْرِ فَوْقَ الدَّرَجِ، حَتَّى خَبَتْ دَهْشَةُ الشُّكْرِ أَمَامَ كَثْرَةِ العَطَاءِ.',
      camera_direction: 'Measured push-in toward an ornate arched cedar and sandstone orchard gate.',
      sound_design: 'Soft footsteps on warm stone tiles, faint creak of woven harvest baskets.',
      image_prompt: `Ornate carved Levantine sandstone and cedar archway opening onto a bountiful orchard, woven baskets overflowing with pomegranates and dates on sunlit steps, robe sleeve silhouette by a pillar, no faces. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow push-in toward the open archway as an ordinary robe sleeve shifts subtly beside the stone pillar and warm dust motes drift across golden light beams.',
      reverence_note: 'Only an ordinary parable character’s robe sleeve silhouette; no faces.',
      artwork_url: GATE_ARTWORK_URL,
    },
    {
      scene_number: 5,
      act: 'Setup',
      chapter_title: 'Act 2: Wealth & The Boast',
      title_en: 'Storehouses and Bronze Scales',
      title_ar: 'الخَزَائِنُ وَالمَوَازِينُ',
      duration_sec: 8,
      narration_en:
        'Inside the courtyard, brass lanterns lit stacked jars of oil and stamped trade ledgers. Prosperity began speaking louder than conscience.',
      narration_ar:
        'فِي فِنَاءِ الدَّارِ، أَضَاءَتِ القَنَادِيلُ النُّحَاسِيَّةُ جِرَارَ الزَّيْتِ وَأَلْوَاحَ الحِسَابِ، فَأَصْبَحَ بَرِيقُ الثَّرَاءِ أَعْلَى صَوْتًا مِنَ الضَّمِيرِ.',
      camera_direction: 'Gentle pan across clay amphorae, gleaming bronze scales, and warm lantern sconces.',
      sound_design: 'Delicate clink of bronze weights, steady quiet crackling of oil lamps.',
      image_prompt: `Vaulted Levantine sandstone storeroom lined with sealed terracotta oil jars, balanced bronze scales, and glowing burnished gold hanging lanterns casting warm amber arcs, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Gentle left-to-right pan while hanging brass lanterns sway faintly and golden flame reflections flicker smoothly across polished bronze and clay.',
      reverence_note: 'Still life of ancient trade objects and Levantine architecture only.',
    },
    {
      scene_number: 6,
      act: 'Setup',
      chapter_title: 'Act 2: Wealth & The Boast',
      title_en: 'Two Shadows Along the Wall',
      title_ar: 'ظِلَّانِ عَلَى الجِدَارِ',
      duration_sec: 9,
      narration_en:
        'Walking beside a humble companion, the wealthy man weighed his own stature by larger flocks, fuller vaults, and stronger alliances.',
      narration_ar:
        'سَارَ بِجِوَارِ صَاحِبِهِ المُتَوَاضِعِ يَزِنُ قَدْرَهُ بِكَثْرَةِ مَالِهِ وَوُفْرَةِ أَعْوَانِهِ، يَتَبَاهَى بِصَوْتٍ هَادِئٍ تَسْكُنُهُ العَظَمَةُ.',
      camera_direction: 'Side tracking shot following two elongated afternoon shadows moving across warm sandstone.',
      sound_design: 'Soft crunch of sandals on terracotta gravel, quiet rustle of olive leaves.',
      image_prompt: `Two elongated human shadows cast diagonally across a textured terracotta sandstone garden wall framed by olive boughs and warm sunset glow, no faces. ${STYLE_LOCK}`,
      motion_prompt:
        'Steady horizontal tracking pan matching two elongated shadows walking along the stone wall while olive branches sway overhead in amber light.',
      reverence_note: 'Uses cast shadows of ordinary parable characters on a wall; no faces.',
    },
    {
      scene_number: 7,
      act: 'Turning Point',
      chapter_title: 'Act 2: Wealth & The Boast',
      title_en: 'Touching the Heavy Vines',
      title_ar: 'بَيْنَ العَرِيشِ المُثْقَلِ',
      duration_sec: 9,
      narration_en:
        'Stepping beneath the shaded trellis, he lifted a heavy vine cluster and declared aloud: this sanctuary will never decay or end.',
      narration_ar:
        'دَخَلَ تَحْتَ ظِلِّ العَرِيشِ، فَرَفَعَ عُنْقُودًا ثَقِيلًا وَقَالَ بِغُرُورٍ: مَا أَظُنُّ أَنْ تَبِيدَ هَذِهِ الجَنَّةُ أَبَدًا.',
      camera_direction: 'Close-up tilt from ordinary hands lifting ripe grapes up toward darkening lapis sky.',
      sound_design: 'Crisp rustle of grape leaves, low contemplative cello note entering gently.',
      image_prompt: `Close framing of ordinary weathered hands gently lifting a ripe dark grape cluster beneath a wooden pergola, terracotta walls and lapis twilight rising beyond, no faces. ${STYLE_LOCK}`,
      motion_prompt:
        'Subtle upward camera tilt as weathered fingers gently turn a cluster of grapes and dappled golden shadows ripple across swaying vine leaves.',
      reverence_note: 'Hands-only symbolic framing of an ordinary parable figure.',
    },
    {
      scene_number: 8,
      act: 'Turning Point',
      chapter_title: 'Act 2: Wealth & The Boast',
      title_en: 'The Sundial at Dusk',
      title_ar: 'المِزْوَلَةُ عِنْدَ الغُرُوبِ',
      duration_sec: 9,
      narration_en:
        'He even doubted that any final Hour would arrive—and boasted that if returned to his Lord, he would inherit still better.',
      narration_ar:
        'وَمَا ظَنَّ السَّاعَةَ قَائِمَةً، بَلْ زَعَمَ أَنَّهُ إِنْ رُدَّ إِلَى رَبِّهِ فَسَيَجِدُ خَيْرًا مِنْهَا مُنْقَلَبًا.',
      camera_direction: 'Static wide shot of a carved stone sundial on an elevated terrace overlooking the darkening valley.',
      sound_design: 'Distant evening wind whistling softly past carved stone arches.',
      image_prompt: `Carved sandstone sundial resting on a Levantine stone balcony parapet overlooking vast terraced orchards fading under deep lapis dusk, a burnished gold lantern glowing nearby, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow push-in toward the stone sundial as its twilight shadow stretches imperceptibly longer and distant valley palms sway beneath deepening indigo clouds.',
      reverence_note: 'Architectural sundial and twilight landscape metaphor; non-figural.',
    },
    {
      scene_number: 9,
      act: 'Turning Point',
      chapter_title: "Act 3: The Companion's Counsel",
      title_en: 'Dust and Living Clay',
      title_ar: 'مِنْ تُرَابٍ ثُمَّ حَيَاةٍ',
      duration_sec: 9,
      narration_en:
        'His companion answered without envy, pointing down to the earthen path: have you forgotten the One who shaped you from dust?',
      narration_ar:
        'أَجَابَهُ صَاحِبُهُ بِصِدْقٍ دُونَ حَسَدٍ مُشِيرًا إِلَى التُّرَابِ: أَكَفَرْتَ بِالَّذِي خَلَقَكَ مِنْ تُرَابٍ ثُمَّ سَوَّاكَ بَشَرًا؟',
      camera_direction: 'Gentle tilt down from a terracotta vessel to dry dust meeting a clear trickle of water.',
      sound_design: 'Calm solitary ney flute phrase, soft trickle of water over earth.',
      image_prompt: `Low intimate view of dry terracotta earth beside a narrow stone irrigation channel where a single green shoot rises next to a clay water jug, warm golden lantern reflection, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Gentle downward tilt as clear water glides along the stone trough and the single delicate green sprout quivers softly in the evening air.',
      reverence_note: 'Earth, clay vessel, and water symbolism only.',
    },
    {
      scene_number: 10,
      act: 'Turning Point',
      chapter_title: "Act 3: The Companion's Counsel",
      title_en: 'Four Humble Words',
      title_ar: 'مَا شَاءَ اللَّهُ لَا قُوَّةَ إِلَّا بِاللَّهِ',
      duration_sec: 9,
      narration_en:
        'If only, when crossing your own threshold, you had whispered: what God wills shall be; no strength endures except through Him.',
      narration_ar:
        'وَلَوْلَا إِذْ دَخَلْتَ جَنَّتَكَ قُلْتَ بِإِخْبَاتٍ: مَا شَاءَ اللَّهُ لَا قُوَّةَ إِلَّا بِاللَّهِ وَحْدَهُ.',
      camera_direction: 'Symmetrical pull-back through the open garden doorway into warm lantern twilight.',
      sound_design: 'Wooden gate creaking gently, warm evening crickets softening.',
      image_prompt: `Symmetrical wide view looking through an open carved timber orchard threshold into terraced palms under a deep lapis twilight sky, burnished gold lanterns illuminating sandstone posts, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow symmetrical pull-back through the carved doorway as hanging gold lanterns swing almost imperceptibly and palm silhouettes sway against the lapis sky.',
      reverence_note: 'Symbolic architectural doorway and lantern light only.',
    },
    {
      scene_number: 11,
      act: 'Turning Point',
      chapter_title: "Act 3: The Companion's Counsel",
      title_en: 'Water That Can Sink Away',
      title_ar: 'مَاءٌ غَائِرٌ فِي الأَرْضِ',
      duration_sec: 9,
      narration_en:
        'He warned gently: the One who filled these terraces can send a sudden reckoning from above, or sink your river beyond reach.',
      narration_ar:
        'ثُمَّ حَذَّرَهُ بِرِفْقٍ: إِنَّ القَادِرَ عَلَى إِنْبَاتِهَا قَادِرٌ أَنْ يُرْسِلَ عَلَيْهَا حُسْبَانًا مِنَ السَّمَاءِ أَوْ يُصْبِحَ مَاؤُهَا غَوْرًا.',
      camera_direction: 'Slow overhead tilt looking down into dark reflecting water within a stone basin.',
      sound_design: 'Single water droplet echoing into a stone cistern, faint distant rumble.',
      image_prompt: `Overhead angle looking into a carved Levantine stone irrigation basin reflecting lapis storm clouds and a solitary brass lantern, concentric ripples expanding slowly across dark water, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow push-in toward the dark stone basin as concentric ripples spread outward from a single falling droplet and lantern reflections bend across the surface.',
      reverence_note: 'Reflective water basin symbolism; completely non-figural.',
    },
    {
      scene_number: 12,
      act: 'Climax',
      chapter_title: 'Act 4: The Night Decree & Dawn',
      title_en: 'The Hush of Lapis Twilight',
      title_ar: 'سُكُونُ الشَّفَقِ اللَّازَوَرْدِيِّ',
      duration_sec: 9,
      narration_en:
        'Then lapis twilight settled over the valley without a sound. Dark clouds gathered above the palms while one brass lantern trembled.',
      narration_ar:
        'ثُمَّ هَبَطَ شَفَقٌ لَازَوَرْدِيٌّ عَلَى الوَادِي بِصَمْتٍ تَامٍّ، وَتَكَاثَفَتِ السُّحُبُ فَوْقَ النَّخِيلِ بَيْنَمَا ارْتَجَفَ قِنْدِيلٌ وَحِيدٌ.',
      camera_direction: 'Slow creeping push-in on a solitary oil lantern atop a sandstone wall under storm clouds.',
      sound_design: 'Sudden hush of night insects, deep wind swell rising across stone walls.',
      image_prompt: `Deep lapis twilight sky with sweeping storm clouds gathering over silent terraced vineyards, bending date palm silhouettes, a solitary burnished gold brass lantern glowing on a terracotta wall, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow creeping push-in toward the glowing wall lantern as its warm flame flickers sharply, palm crowns bend in rising wind, and storm clouds roll forward.',
      reverence_note: 'Weather, twilight sky, palm silhouettes, and lantern light only.',
      artwork_url: TEMPEST_ARTWORK_URL,
    },
    {
      scene_number: 13,
      act: 'Climax',
      chapter_title: 'Act 4: The Night Decree & Dawn',
      title_en: 'The Decree in the Night',
      title_ar: 'أَمْرٌ فِي جَوْفِ اللَّيْلِ',
      duration_sec: 9,
      narration_en:
        'While the estate slept behind bolted timber doors, a swift calamity encircled every terrace. High sandstone walls could negotiate nothing.',
      narration_ar:
        'وَبَيْنَمَا غَفَتِ الدَّارُ خَلْفَ أَبْوَابِهَا المُغْلَقَةِ، أَحَاطَ القَدَرُ بِالثَّمَرِ كُلِّهِ، فَلَمْ تُغْنِ الأَسْوَارُ العَالِيَةُ شَيْئًا.',
      camera_direction: 'Dramatic wide pan across wind-lashed vine trellises and sweeping sheets of night rain.',
      sound_design: 'Rolling distant thunder, rushing gale through palms, snapping cedar beams.',
      image_prompt: `Dramatic nocturnal tempest sweeping across ancient Levantine terraced vineyards, sheets of rain and swirling golden dust under deep lapis lightning-lit clouds over bending timber trellises, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Sweeping wide pan as diagonal rain streaks across the frame, wooden trellises shudder in the gale, and palm leaves whip wildly in storm wind.',
      reverence_note: 'Natural tempest over empty architectural terraces; strictly reverent.',
    },
    {
      scene_number: 14,
      act: 'Climax',
      chapter_title: 'Act 4: The Night Decree & Dawn',
      title_en: 'Fallen Upon Its Trellises',
      title_ar: 'خَاوِيَةٌ عَلَى عُرُوشِهَا',
      duration_sec: 10,
      narration_en:
        'Morning broke cool and pale. Every timber trellis lay collapsed across cracked earth, and the silver river had vanished beneath silent stone.',
      narration_ar:
        'أَشْرَقَ الصَّبَاحُ بَارِدًا شَاحِبًا، فَإِذَا العُرُوشُ قَدْ هَوَتْ فَوْقَ أَرْضٍ مُتَشَقِّقَةٍ، وَغَارَ النَّهْرُ الفِضِّيُّ تَحْتَ الحِجَارَةِ.',
      camera_direction: 'Slow crane pull-back revealing the full silence of the collapsed terraced valley.',
      sound_design: 'Quiet morning air over dry earth, solitary distant bird call.',
      image_prompt: `Pale golden sunrise breaking over collapsed cedar vine trellises and dry cracked terracotta earth beside an empty riverbed, silent wooden waterwheel standing in cool mist, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow ascending crane pull-back as pale dawn mist drifts low across the dry cracked riverbed and faint dust curls over fallen timber.',
      reverence_note: 'Post-storm landscape and collapsed trellises; non-figural.',
      artwork_url: DAWN_ARTWORK_URL,
    },
    {
      scene_number: 15,
      act: 'Reflection',
      chapter_title: 'Act 4: The Night Decree & Dawn',
      title_en: 'Turning Empty Palms',
      title_ar: 'تَقْلِيبُ الكَفَّيْنِ',
      duration_sec: 10,
      narration_en:
        'Facing everything he had spent a lifetime building, he turned his empty hands in quiet grief—wishing he had remembered before one quiet twilight closes.',
      narration_ar:
        'وَقَفَ أَمَامَ مَا أَنْفَقَ فِيهِ عُمْرَهُ يُقَلِّبُ كَفَّيْهِ فِي نَدَمٍ صَامِتٍ، يَتَمَنَّى لَوْ أَفَاقَ قَبْلَ أَنْ يُطْبِقَ شَفَقٌ هَادِئٌ.',
      camera_direction: 'Intimate foreground focus on dust-coated open hands silhouetted against misty golden ruins.',
      sound_design: 'Gentle exhale of morning wind, single tender oud chord lingering.',
      image_prompt: `Close symbolic framing of an ordinary man's dust-dusted open palms turning slowly upward in quiet regret, backlit by pale golden dawn over blurred fallen vine trellises, no face. ${STYLE_LOCK}`,
      motion_prompt:
        'Subtle slow push-in as ordinary dust-covered hands turn slowly palms-upward while fine grains of dry earth slip softly between fingers in warm backlight.',
      reverence_note: 'Hands-only symbolic gesture of an ordinary parable character; no face.',
    },
    {
      scene_number: 16,
      act: 'Reflection',
      chapter_title: 'Act 4: The Night Decree & Dawn',
      title_en: 'What Outlasts the Harvest',
      title_ar: 'البَاقِيَاتُ الصَّالِحَاتُ',
      duration_sec: 9,
      narration_en:
        'No ally rose from the valley to rebuild what fell. In the hush of sunrise, only devotion to the True Protector endures.',
      narration_ar:
        'لَمْ تَنْهَضْ فِئَةٌ تَنْصُرُهُ مِنْ دُونِ اللَّهِ؛ وَفِي سُكُونِ الشُّرُوقِ، لَا تَبْقَى إِلَّا الوَلَايَةُ لِلَّهِ الحَقِّ وَحْدَهُ.',
      camera_direction: 'Slow upward tilt from a single dew-lit wildflower in terracotta stone to a serene sunrise sky.',
      sound_design: 'Warm sustained string harmonic fading gently into peaceful morning stillness.',
      image_prompt: `Serene wide Levantine valley at golden sunrise where a single dew-lit desert flower rises between weathered terracotta stones beside a quiet arch, soft lapis sky warming to gold, no people. ${STYLE_LOCK}`,
      motion_prompt:
        'Slow ascending tilt from the gently swaying dew-lit flower up into luminous golden clouds drifting serenely across the clearing lapis sky.',
      reverence_note: 'Symbolic sunrise and desert wildflower closing frame; non-figural.',
    },
  ],
};
