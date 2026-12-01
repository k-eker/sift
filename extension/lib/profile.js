// Default search profile. Everything here is editable in the dashboard (Settings), and the saved
// copy wins. A new install starts with no home town and no skills; Today asks for both.
// Skill weights: 3 = core (proven, want to use), 2 = strong, 1 = supporting.
// Terms: lowercase match as whole tokens; a leading "=" makes a term case-sensitive.
(function (g) {
  const JT = g.JT;

  // Common skills with the words that count as a match, offered as one-click picks in Settings
  // (Skills and "Tech you don't list"). Not scored unless added to the profile.
  JT.skillLibrary = [
    { name: 'TypeScript', terms: ['typescript', '=TS'] },
    { name: 'JavaScript', terms: ['javascript', 'ecmascript', 'es6'] },
    { name: 'React', terms: ['=React', 'react.js', 'reactjs', 'next.js', 'nextjs'] },
    { name: 'Vue.js', terms: ['vue', 'vue.js', 'vuejs', 'nuxt'] },
    { name: 'Angular', terms: ['angular', 'angularjs'] },
    { name: 'Svelte', terms: ['svelte', 'sveltekit'] },
    { name: 'Node.js', terms: ['node.js', 'nodejs', 'node js', 'nestjs', 'express.js', '=Node'] },
    { name: 'Python', terms: ['python', 'django', 'fastapi', 'flask'] },
    { name: 'Java', terms: ['java', 'spring boot', '=Spring'] },
    { name: 'Kotlin', terms: ['kotlin'] },
    { name: 'C#', terms: ['c#', 'csharp', 'c sharp'] },
    { name: '.NET', terms: ['.net', 'dotnet', 'asp.net', '.net core'] },
    { name: 'Go', terms: ['golang', '=Go,', '=Go)', '=Go/', '=Go and', '=(Go'] },
    { name: 'Rust', terms: ['rust'] },
    { name: 'C++', terms: ['c++', 'cpp'] },
    { name: 'Ruby', terms: ['ruby', 'rails', 'ruby on rails'] },
    { name: 'PHP', terms: ['php', 'laravel', 'symfony'] },
    { name: 'Scala', terms: ['scala'] },
    { name: 'Elixir', terms: ['elixir', 'phoenix framework'] },
    { name: 'Swift / iOS', terms: ['=Swift', 'swiftui', 'objective-c'] },
    { name: 'Android', terms: ['android sdk', 'jetpack compose'] },
    { name: 'React Native', terms: ['react native'] },
    { name: 'Flutter', terms: ['flutter', 'dart'] },
    { name: 'SQL', terms: ['sql', 'mysql', 'postgres', 'postgresql', 'sqlite'] },
    { name: 'GraphQL', terms: ['graphql', 'apollo'] },
    { name: 'AWS', terms: ['aws', 'amazon web services', 'lambda', 'dynamodb', 'cloudformation', 'aws cdk', 'ec2', 's3'] },
    { name: 'Google Cloud', terms: ['gcp', 'google cloud', 'firebase', 'cloud functions'] },
    { name: 'Azure', terms: ['azure'] },
    { name: 'Docker', terms: ['docker', 'containers', 'containerised', 'containerized'] },
    { name: 'Kubernetes', terms: ['kubernetes', 'k8s', 'eks', 'gke'] },
    { name: 'Terraform', terms: ['terraform', 'pulumi'] },
    { name: 'CI/CD', terms: ['ci/cd', 'cicd', 'jenkins', 'github actions', 'gitlab ci', 'continuous integration'] },
    { name: 'Kafka', terms: ['kafka'] },
    { name: 'Data platforms', terms: ['apache spark', '=Spark', 'snowflake', 'dbt', 'databricks', 'airflow'] },
    { name: 'Machine learning', terms: ['machine learning', 'pytorch', 'tensorflow', 'scikit-learn', 'deep learning'] },
    { name: 'LLMs / AI', terms: ['llm', 'llms', 'large language model', 'large language models', 'generative ai', 'genai', 'gen ai', '=RAG', 'ai agents', 'agentic', 'prompt engineering'] },
    { name: 'Unity', terms: ['unity', 'unity3d', 'unity 3d'] },
    { name: 'Unreal', terms: ['unreal', 'unreal engine', 'ue5', 'ue4'] },
    { name: 'Three.js / WebGL', terms: ['three.js', 'threejs', 'webgl', 'webgpu', 'react three fiber', 'r3f', 'babylon.js', 'babylonjs'] },
    { name: 'Real-time 3D', terms: ['real-time 3d', 'realtime 3d', 'real time 3d', '3d rendering', 'real-time rendering', 'rendering engine', 'game engine', 'virtual reality', 'augmented reality', 'mixed reality'] },
    { name: 'Games', terms: ['games', 'gaming', 'gameplay', 'game studio', 'game development', 'video game', 'mobile game', 'live ops', 'liveops'] },
    { name: 'Full stack', terms: ['full stack', 'full-stack', 'fullstack'] },
    { name: 'Leadership', terms: ['tech lead', 'team lead', 'technical lead', 'leadership', 'mentor', 'mentoring', 'line management', 'stakeholder', 'stakeholders'] },
    { name: 'Embedded', terms: ['embedded c', 'rtos', 'firmware'] },
    { name: 'Blockchain', terms: ['solidity', 'blockchain', 'web3', 'smart contracts'] },
    { name: 'Salesforce / SAP', terms: ['salesforce', '=SAP'] },
  ];

  JT.defaultProfile = {
    version: 1,
    currency: 'GBP',
    salary: {
      floor: 50000, // below this a role scores low on pay
      target: 75000, // at or above this a role scores high
      dayRateFloor: 400, // contracts
    },
    weeklyTarget: 10,
    followUpDays: 7,
    ghostAfterDays: 30,
    locations: {
      remote: true, // remote roles open to people in the UK
      home: '', // hybrid and on-site roles score by distance from here (lib/places.js); empty = not scored
      nearMiles: 15, // offices this close score full marks
      halfMiles: 90, // how fast the score falls with distance (lower = closer matters more)
      farMiles: 100, // hybrid offices further than this get a warning
      onsiteMaxMiles: 35, // on-site roles further than this are deal-breakers
      maxOfficeDays: 3,
      onsite: false,
    },
    weights: { pay: 35, fit: 30, location: 15, level: 10, odds: 10 },
    // How well each seniority suits you, out of 100. A level scored 0 is a deal-breaker.
    levels: { head: 70, principal: 85, staff: 85, lead: 85, senior: 85, manager: 70, mid: 65, junior: 30 },

    // Your skills ({ name, weight, terms }). Pick from JT.skillLibrary in Settings or write your own.
    skills: [],

    // Tech you don't list ({ name, terms }). If a posting asks for these, they show as gaps and pull fit down.
    gaps: [],

    // Words in the title that mean "this is my kind of role" (small fit bonus).
    titleBoost: [],

    // Employers known to pay well above the UK market. Used only when a job posts no salary: the
    // estimate is multiplied by `mult`. Rough figures for ranking, not offers. Names match LinkedIn's.
    payTiers: [
      { name: 'Top payer', mult: 2, companies: ['OpenAI', 'Anthropic', 'Google DeepMind', 'DeepMind', 'Isomorphic Labs', 'xAI',
        'Jane Street', 'Citadel', 'Citadel Securities', 'Hudson River Trading', 'Jump Trading', 'Jump Trading Group', 'XTX Markets',
        'Two Sigma', 'D. E. Shaw', 'D. E. Shaw & Co.', 'G-Research', 'Optiver', 'IMC Trading', 'Squarepoint Capital',
        'Tower Research Capital', 'Five Rings', 'Radix Trading', 'Millennium', 'Point72'] },
      { name: 'Pays above market', mult: 1.4, companies: ['Google', 'Meta', 'Apple', 'Amazon', 'Amazon Web Services (AWS)', 'Microsoft',
        'Microsoft AI', 'Netflix', 'NVIDIA', 'Stripe', 'Databricks', 'Snowflake', 'Uber', 'Airbnb', 'Bloomberg', 'Palantir Technologies',
        'Datadog', 'Coinbase', 'Scale AI', 'Cohere', 'Mistral AI', 'Hugging Face', 'ElevenLabs', 'Synthesia', 'Wayve', 'PolyAI',
        'Perplexity', 'Anysphere', 'Cursor', 'Figma', 'Canva', 'Spotify', 'Shopify', 'Cloudflare', 'Roblox', 'Epic Games',
        'Riot Games', 'Bending Spoons'] },
    ],

    // Phrases that are deal-breakers or worth a warning.
    flags: [
      { level: 'bad', block: true, text: 'Security clearance', terms: ['security clearance', 'sc clearance', 'sc cleared', 'dv clearance', 'dv cleared', 'active clearance', 'eligible for sc', 'sc eligible'] },
      { level: 'bad', block: false, text: 'Commission-based', terms: ['commission only', 'commission-only', 'unpaid'] },
      { level: 'warn', block: false, text: 'Relocation needed', terms: ['relocate to', 'relocation required', 'must relocate'] },
      { level: 'warn', block: false, text: 'Shift or on-call work', terms: ['night shift', 'shift pattern', '24/7 on-call', 'on call rota'] },
      { level: 'warn', block: false, text: 'Gambling industry', terms: ['igaming', 'sportsbook', 'casino', 'betting'] },
      { level: 'good', block: false, text: 'Equity', terms: ['share options', 'stock options', 'emi options', 'emi scheme', 'equity package', 'equity stake', 'equity compensation', 'meaningful equity', '=RSUs', '=RSU'] },
      { level: 'good', block: false, text: 'Bonus', terms: ['annual bonus', 'performance bonus', 'bonus scheme', 'bonus plan', 'discretionary bonus', 'company bonus', 'bonus up to'] },
      { level: 'good', block: false, text: '4-day week', terms: ['4 day week', '4-day week', 'four day week', 'four-day week', '32 hour week'] },
    ],
  };

  // Merge a saved profile over the defaults so new default fields appear after updates.
  JT.mergeProfile = (saved) => {
    const d = JT.defaultProfile;
    if (!saved) return structuredClone(d);
    return {
      ...structuredClone(d),
      ...saved,
      salary: { ...d.salary, ...(saved.salary || {}) },
      locations: { ...d.locations, ...(saved.locations || {}) },
      weights: { ...d.weights, ...(saved.weights || {}) },
      levels: { ...d.levels, ...(saved.levels || {}) },
    };
  };
})(globalThis);
