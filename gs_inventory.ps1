param(
    [ValidateSet('status', 'scan', 'rebuild', 'all')]
    [string]$Mode = 'scan',
    [switch]$IncludeExcluded,
    [switch]$Hash,
    [switch]$Quiet
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = 'F:\Users\User\airflow_migration_project'
$LogFile = Join-Path $ProjectRoot 'data\gs_inventory.log'
$StateFile = Join-Path $ProjectRoot 'data\gs_inventory_state.json'
$JsonOut = Join-Path $ProjectRoot 'file_inventory.json'
$CsvOut = Join-Path $ProjectRoot 'file_inventory.csv'
$MdOut = Join-Path $ProjectRoot 'file_inventory.md'

$ExcludeDirs = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
@(
    '.venv', 'node_modules', '__pycache__', '.git', '.cache', '.npm', '.gemini',
    'blobs', 'extra_storage', 'js-code-sandbox', 'tr4200812', '.agents', '.ai_memory',
    'infinity_memory', 'data', 'deploy_out',
    'element', 'WhoisWho', 'bot_vscode_sim', 'uploads', 'bin', 'logs'
) | ForEach-Object { [void]$ExcludeDirs.Add($_) }

$ExcludeSuffixes = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
@('.pyc', '.pyo', '.partial', '.partial-0', '.partial-1', '.partial-2', '.partial-3',
    '.partial-4', '.partial-5', '.partial-6', '.partial-7', '.partial-8', '.partial-9',
    '.partial-10', '.partial-11') | ForEach-Object { [void]$ExcludeSuffixes.Add($_) }

$TextExt = [System.Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
@(
    '.py', '.pyi', '.pyw', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts',
    '.json', '.jsonl', '.jsonc', '.md', '.markdown', '.txt', '.csv', '.tsv', '.html', '.htm',
    '.css', '.scss', '.sass', '.less', '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf',
    '.bat', '.cmd', '.ps1', '.psm1', '.psd1', '.sh', '.bash', '.zsh', '.fish',
    '.go', '.rs', '.java', '.kt', '.kts', '.scala', '.c', '.h', '.cc', '.cpp', '.cxx',
    '.hpp', '.hh', '.cs', '.fs', '.fsx', '.vb', '.sql', '.graphql', '.gql',
    '.xml', '.svg', '.env', '.envrc', '.log', '.dot', '.lock', '.gitignore', '.gitattributes',
    '.properties', '.gradle', '.cmake', '.mk', '.make', '.dockerfile', '.r', '.R',
    '.jl', '.lua', '.pl', '.pm', '.t', '.php', '.rb', '.erb', '.ex', '.exs', '.erl',
    '.hrl', '.ml', '.mli', '.hs', '.lhs', '.clj', '.cljs', '.dart', '.swift',
    '.m', '.mm', '.asm', '.s', '.S', '.v', '.sv', '.vhd', '.vhdl', '.tex', '.bib',
    '.rst', '.adoc', '.org', '.nix', '.proto', '.thrift', '.avro', '.ini',
    '.vue', '.svelte', '.astro', '.twig', '.jinja', '.j2', '.hbs', '.ejs', '.pug', '.jade',
    '.coffee', '.litcoffee', '.elm', '.purs', '.res', '.resi', '.zig', '.nim',
    '.cr', '.nimble', '.ml', '.v', '.vala', '.gpr', '.adb', '.ads',
    '.bat', '.vbs', '.wsf', '.hta', '.ahk', '.autokey',
    '.groovy', '.gradle', '.kts', '.clj', '.edn',
    '.ipynb', '.rmd', '.qmd', '.sage',
    '.tf', '.tfvars', '.hcl', '.nomad',
    '.bicep', '.azcli', '.ps1xml',
    '.map', '.min.css', '.min.js', '.d.ts', '.stories.js', '.spec.js', '.test.js',
    '.requirements', '.setup.cfg', '.pipfile', '.flake8', '.pylintrc', '.mypy.ini',
    '.eslintrc', '.prettierrc', '.babelrc', '.npmrc', '.yarnrc',
    '.editorconfig', '.prettierignore', '.eslintignore', '.dockerignore',
    '.hgrc', '.hgignore', '.npmignore',
    '.gitkeep', '.keep', '.placeholder',
    '.csv', '.tsv', '.parquet', '.feather',
    '.ini', '.desktop', '.service', '.timer',
    '.po', '.pot', '.mo', '.strings',
    '.resx', '.restext', '.resources',
    '.plist', '.storyboard', '.xib',
    '.gml', '.gd', '.tscn', '.tres', '.cfg',
    '.uc', '.ucx', '.upkg',
    '.bat', '.cmd', '.ps1', '.psm1',
    '.sql', '.ddl', '.dml',
    '.proto', '.thrift', '.avdl',
    '.bzl', '.bazel', '.star',
    '.sbt', '.sc', '.scala',
    '.vapi', '.gir', '.vala',
    '.podspec', '.podspec.json',
    '.gradle', '.sbt', '.cabal',
    '.gemspec', '.rakefile', '.gemfile',
    '.csproj', '.fsproj', '.vbproj', '.sln', '.vcxproj', '.props', '.targets',
    '.qmake', '.pro', '.pri',
    '.cmake', '.am', '.ac', '.m4',
    '.mk', '.makefile', 'makefile', 'gnumakefile',
    '.dockerfile', 'dockerfile', 'containerfile',
    '.vagrantfile', 'vagrantfile',
    '.rakefile', 'rakefile',
    '.gemfile', 'gemfile',
    '.brewfile', 'brewfile',
    '.editorconfig', '.gitconfig',
    '.mailmap', '.gitmodules',
    '.gitattributes', '.gitignore',
    '.hgignore', '.hgtags',
    '.babelrc', '.browserslistrc',
    '.stylelintrc', '.stylelintignore',
    '.commitlintrc', '.huskyrc',
    '.nvmrc', '.node-version', '.python-version', '.ruby-version',
    '.java-version', '.sdkmanrc', '.tool-versions',
    '.terraform.lock.hcl', '.terraformrc',
    '.netrc', '.npmrc', '.yarnrc.yml',
    '.env.local', '.env.development', '.env.production', '.env.test',
    '.env.example', '.env.sample', '.env.template',
    '.credentials', '.secrets', '.secret',
    '.pem', '.key', '.crt', '.cer', '.der', '.p12', '.pfx',
    '.pub', '.gpg', '.asc', '.sig', '.minisig',
    '.md', '.markdown', '.mdx', '.mdown',
    '.rst', '.rest', '.textile', '.creole',
    '.adoc', '.asciidoc', '.asc',
    '.org', '.muse', '.pod',
    '.tex', '.sty', '.cls', '.bib', '.bbl', '.idx', '.toc',
    '.groff', '.man', '.nroff', '.troff',
    '.rtf', '.doc', '.docx', '.odt', '.ods', '.odp',
    '.pdf', '.ps', '.dvi',
    '.epub', '.mobi', '.azw', '.azw3',
    '.pages', '.numbers', '.key',
    '.texi', '.info',
    '.ltx', '.ctx',
    '.bib', '.bst', '.dtx', '.ins',
    '.ltx', '.sty',
    '.cls', '.clo',
    '.fmt', '.efmt',
    '.mf', '.mp', '.mplib',
    '.dvi', '.xdv',
    '.ps', '.eps', '.epsf',
    '.pdf', '.ai', '.eps',
    '.svgz', '.webp', '.avif', '.heic', '.heif',
    '.ico', '.icns', '.cur', '.ani',
    '.bmp', '.gif', '.png', '.jpg', '.jpeg', '.tif', '.tiff',
    '.psd', '.ai', '.sketch', '.fig', '.xd',
    '.mp4', '.webm', '.mkv', '.avi', '.mov', '.wmv', '.flv', '.m4v', '.mpg', '.mpeg',
    '.mp3', '.wav', '.flac', '.aac', '.ogg', '.oga', '.m4a', '.wma', '.opus',
    '.zip', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.zst', '.lz4', '.7z', '.rar',
    '.jar', '.war', '.ear', '.nar', '.whl', '.egg', '.deb', '.rpm', '.msi', '.exe',
    '.dll', '.so', '.dylib', '.lib', '.a', '.o', '.obj', '.pdb', '.ilk', '.exp',
    '.class', '.pyc', '.pyd', '.pyo',
    '.wasm', '.bc', '.ll', '.s', '.asm',
    '.db', '.sqlite', '.sqlite3', '.mdb', '.accdb',
    '.parquet', '.feather', '.arrow', '.orc', '.avro',
    '.csv.gz', '.json.gz', '.jsonl.gz',
    '.bin', '.dat', '.data', '.raw', '.blob',
    '.iso', '.img', '.vhd', '.vhdx', '.qcow2',
    '.pak', '.resource', '.assets', '.bundle',
    '.ttf', '.otf', '.woff', '.woff2', '.eot',
    '.pfb', '.pfa', '.bdf', '.pcf',
    '.afm', '.tfm', '.vf',
    '.glsl', '.vert', '.frag', '.geom', '.tesc', '.tese', '.comp', '.mesh', '.tesc',
    '.metal', '.hlsl', '.cg', '.shader',
    '.spv', '.spirv', '.dxil', '.dxo',
    '.blend', '.blend1', '.fbx', '.obj', '.gltf', '.glb', '.dae', '.3ds', '.max', '.ma', '.mb',
    '.usd', '.usda', '.usdc', '.usdz',
    '.abc', '.bgeo', '.nc', '.vdb',
    '.mov', '.braw', '.r3d', '.ari',
    '.dng', '.cr2', '.cr3', '.nef', '.arw', '.orf', '.rw2', '.pef', '.sr2',
    '.raf', '.raw', '.erf', '.mrw', '.dcr', '.kdc', '.3fr', '.mef', '.nrw', '.srw',
    '.xmp', '.icc', '.icm',
    '.ttc', '.dfont', '.sfd', '.ufont',
    '.mid', '.midi', '.kar', '.rmi',
    '.aac', '.m4a', '.m4b', '.m4p', '.m4r',
    '.ape', '.wv', '.mpc', '.ofr', '.tta', '.ra',
    '.amr', '.awb', '.mmf', '.au', '.snd', '.aiff', '.aif', '.caf', '.w64',
    '.voc', '.vqf', '.tta', '.mp2', '.mpa', '.mpe', '.mpeg',
    '.3gp', '.3g2', '.3gpp', '.3gpp2',
    '.ogv', '.ogg', '.ogx', '.opus', '.spx', '.opus',
    '.flv', '.f4v', '.f4a', '.f4b', '.f4p',
    '.asf', '.wmv', '.wma', '.wax', '.wvx',
    '.rm', '.rmvb', '.ra', '.ram',
    '.divx', '.xvid', '.m2v', '.mts', '.m2ts', '.ts', '.vob', '.mpg', '.mpeg',
    '.mxf', '.gxf', '.lxf', '.dv', '.hdv',
    '.braw', '.r3d', '.ari', '.mxf',
    '.wav', '.wave', '.bwf',
    '.flac', '.oga', '.ogg', '.opus', '.spx',
    '.mp3', '.mp2', '.mpa', '.mka', '.ac3', '.dts', '.eac3',
    '.aac', '.m4a', '.m4b', '.m4p', '.m4r', '.m4v',
    '.ape', '.wv', '.mpc', '.ofr', '.tta', '.ra', '.rm',
    '.amr', '.awb', '.mmf', '.au', '.snd', '.aiff', '.aif', '.caf', '.w64',
    '.voc', '.vqf', '.tta', '.mp2', '.mpa', '.mpe',
    '.mid', '.midi', '.kar', '.rmi', '.smf', '.xmf', '.mxmf',
    '.m3u', '.m3u8', '.pls', '.xspf', '.asx', '.wax', '.wvx', '.wpl',
    '.cue', '.log', '.nfo', '.diz',
    '.iso', '.img', '.bin', '.cue', '.mdf', '.mds', '.nrg', '.ccd', '.sub', '.bwt', '.dao', '.pdi',
    '.zip', '.tar', '.gz', '.tgz', '.bz2', '.xz', '.zst', '.lz4', '.lzma', '.7z', '.rar', '.cab',
    '.arj', '.lha', '.lzh', '.ace', '.uue', '.uu', '.xxe', '.b64',
    '.jar', '.war', '.ear', '.nar', '.rar', '.zip',
    '.whl', '.egg', '.exe', '.msi', '.msp', '.appx', '.appxbundle',
    '.deb', '.rpm', '.deb', '.rpm', '.pkg', '.tar.gz', '.tgz',
    '.dmg', '.pkg', '.mpkg', '.app', '.ipa',
    '.apk', '.aab', '.xapk', '.apks',
    '.msix', '.msixbundle', '.appx', '.appxbundle',
    '.snap', '.flatpak', '.appimage',
    '.dll', '.so', '.dylib', '.framework', '.bundle', '.plugin', '.ocx', '.ax', '.cpl', '.drv', '.sys', '.vxd',
    '.lib', '.a', '.la', '.lo', '.o', '.obj', '.res', '.exp', '.ilk', '.pdb', '.idb', '.ilk', '.sbr', '.bsc',
    '.class', '.jar', '.war', '.ear', '.nar',
    '.pyc', '.pyd', '.pyo', '.pyz', '.pyw',
    '.lua', '.luac', '.moon',
    '.rb', '.rbc', '.gem', '.wasm',
    '.js', '.mjs', '.cjs', '.wasm', '.map',
    '.ts', '.d.ts', '.map',
    '.jsx', '.tsx', '.vue', '.svelte', '.astro',
    '.dart', '.snap.dart',
    '.kt', '.kts', '.jar', '.aar',
    '.scala', '.sc', '.jar',
    '.clj', '.cljs', '.cljc', '.edn', '.jar',
    '.ex', '.exs', '.beam', '.ez',
    '.erl', '.hrl', '.beam', '.otp',
    '.ml', '.mli', '.cmo', '.cmx', '.cma', '.cmxa', '.cmi', '.cmt', '.cmti', '.annot',
    '.hs', '.lhs', '.hi', '.dyn_o', '.dyn_hi', '.o', '.a',
    '.fs', '.fsi', '.fsx', '.fsscript', '.dll', '.exe',
    '.vb', '.vbs', '.bas', '.cls', '.frm', '.frx', '.vbp', '.vbw',
    '.cs', '.csproj', '.sln', '.dll', '.exe', '.pdb',
    '.go', '.mod', '.sum', '.work',
    '.rs', '.rlib', '.rmeta', '.so', '.dll', '.dylib',
    '.c', '.h', '.o', '.a', '.so', '.dylib', '.dll', '.obj', '.lib', '.exp', '.pdb',
    '.cpp', '.cxx', '.cc', '.hpp', '.hh', '.hxx', '.ipp', '.inl', '.ixx', '.cppm',
    '.m', '.mm', '.swift', '.xcodeproj', '.xcworkspace', '.pbxproj', '.xcconfig',
    '.java', '.class', '.jar', '.war', '.ear', '.jmod', '.jlink',
    '.kt', '.kts', '.ktm', '.ktsm',
    '.scala', '.sc', '.sbt', '.mill',
    '.groovy', '.gvy', '.gy', '.gsh',
    '.dart', '.freezed.dart', '.g.dart',
    '.zig', '.o', '.a', '.so',
    '.nim', '.nimble', '.nims', '.cfg',
    '.cr', '.crc', '.crystal',
    '.v', '.mod', '.sum', '.vlib',
    '.d', '.di', '.ddoc', '.obj', '.lib', '.so', '.a', '.dll', '.dylib',
    '.pas', '.pp', '.dpr', '.dpk', '.lpr', '.lpi', '.lfm', '.pas',
    '.adb', '.ads', '.ali', '.o', '.ali',
    '.ml', '.mli', '.mll', '.mly', '.ocaml', '.opam',
    '.hs', '.lhs', '.cabal', '.hspec',
    '.r', '.rmd', '.R', '.Rmd', '.rds', '.rda', '.RData',
    '.jl', '.toml', '.jl',
    '.lua', '.luac', '.rockspec',
    '.pl', '.pm', '.t', '.pod', '.plx',
    '.php', '.php3', '.php4', '.php5', '.php7', '.php8', '.phtml', '.phps', '.phpt', '.phar',
    '.rb', '.rake', '.gemspec', '.rbw', '.rbi',
    '.py', '.pyw', '.pyx', '.pxd', '.pxi', '.pyi', '.pyz',
    '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.mts', '.cts', '.d.ts',
    '.coffee', '.litcoffee', '.coffee.md',
    '.elm', '.elm.json',
    '.purs', '.purs.json',
    '.res', '.resi', '.rescript',
    '.zig', '.zon',
    '.nim', '.nims', '.nimble',
    '.cr', '.yml',
    '.vala', '.vapi', '.c',
    '.vhd', '.vhdl', '.vho', '.vht', '.vhdx',
    '.sv', '.svh', '.v', '.vh',
    '.uc', '.ucx', '.uasset', '.umap', '.upk',
    '.gd', '.gdshader', '.tscn', '.tres', '.import', '.cfg',
    '.gml', '.yy', '.yyp', '.gmlp',
    '.rpy', '.rpyc', '.rpa',
    '.lua', '.love',
    '.tscript', '.ts',
    '.scpt', '.scptd', '.applescript',
    '.ahk', '.ahk2',
    '.bat', '.cmd', '.btm',
    '.ps1', '.psm1', '.psd1', '.ps1xml', '.pssc', '.psrc', '.cdxml', '.clixml',
    '.vbs', '.vbe', '.wsf', '.wsc', '.wsh', '.hta', '.jse', '.vbe',
    '.sh', '.bash', '.zsh', '.ksh', '.csh', '.tcsh', '.fish', '.ash', '.dash',
    '.bashrc', '.zshrc', '.profile', '.bash_profile', '.bash_login', '.bash_logout',
    '.inputrc', '.screenrc', '.tmux.conf', '.tmuxinator',
    '.vimrc', '.gvimrc', '.nvimrc', '.ideavimrc',
    '.emacs', '.emacs.el', '.emacs.d',
    '.nanorc', '.mkrc',
    '.gitconfig', '.gitignore', '.gitattributes', '.gitmodules', '.gitkeep',
    '.hgignore', '.hgtags', '.hgignore',
    '.svnignore', '.svn',
    '.dockerignore', '.dockerfile', 'dockerfile',
    '.gitpod.yml', '.gitpod.dockerfile',
    '.travis.yml', '.appveyor.yml', '.circleci', '.drone.yml',
    '.gitlab-ci.yml', '.github', 'Jenkinsfile', 'azure-pipelines.yml',
    '.buildkite', '.semaphore', '.codeship', '.shippable',
    '.woodpecker.yml', '.drone.yml', '.gocd', '.teamcity',
    '.pre-commit-config.yaml', '.pre-commit-hooks.yaml',
    '.commitlintrc', '.commitlintrc.js', '.commitlintrc.json', '.commitlintrc.yml',
    '.huskyrc', '.huskyrc.json', '.huskyrc.js',
    '.lintstagedrc', '.lintstagedrc.js', '.lintstagedrc.json', '.lintstagedrc.yml',
    '.czrc', '.cz.json', '.commitizen',
    '.standardrc', '.standardrc.js', '.standardrc.json',
    '.xo-config', '.xo-config.js', '.xo-config.json',
    '.neostandardrc', '.neostandardrc.js', '.neostandardrc.json'
) | ForEach-Object { [void]$TextExt.Add($_) }

$LangMap = [ordered]@{
    '.py' = 'python'; '.pyi' = 'python'; '.pyw' = 'python'; '.pyx' = 'cython'; '.pxd' = 'cython'; '.pxi' = 'cython'
    '.js' = 'javascript'; '.mjs' = 'javascript'; '.cjs' = 'javascript'; '.jsx' = 'javascript'; '.ts' = 'typescript'; '.tsx' = 'typescript'
    '.mts' = 'typescript'; '.cts' = 'typescript'; '.d.ts' = 'typescript'; '.json' = 'json'; '.jsonl' = 'jsonl'; '.jsonc' = 'json'
    '.md' = 'markdown'; '.markdown' = 'markdown'; '.mdx' = 'markdown'; '.html' = 'html'; '.htm' = 'html'; '.xhtml' = 'html'
    '.css' = 'css'; '.scss' = 'scss'; '.sass' = 'sass'; '.less' = 'less'; '.yml' = 'yaml'; '.yaml' = 'yaml'
    '.toml' = 'toml'; '.ini' = 'ini'; '.cfg' = 'config'; '.conf' = 'config'; '.sh' = 'shell'; '.bash' = 'shell'
    '.zsh' = 'shell'; '.ksh' = 'shell'; '.ps1' = 'powershell'; '.psm1' = 'powershell'; '.psd1' = 'powershell'; '.bat' = 'batch'
    '.cmd' = 'batch'; '.go' = 'go'; '.rs' = 'rust'; '.java' = 'java'; '.kt' = 'kotlin'; '.kts' = 'kotlin'
    '.scala' = 'scala'; '.c' = 'c'; '.h' = 'c-header'; '.cpp' = 'cpp'; '.cc' = 'cpp'; '.cxx' = 'cpp'
    '.hpp' = 'cpp-header'; '.hh' = 'cpp-header'; '.hxx' = 'cpp-header'; '.cs' = 'csharp'; '.fs' = 'fsharp'; '.fsx' = 'fsharp'
    '.vb' = 'vb'; '.sql' = 'sql'; '.graphql' = 'graphql'; '.gql' = 'graphql'; '.xml' = 'xml'; '.svg' = 'svg'
    '.svgz' = 'svg'; '.rb' = 'ruby'; '.erb' = 'ruby'; '.gemspec' = 'ruby'; '.php' = 'php'; '.php3' = 'php'
    '.php4' = 'php'; '.php5' = 'php'; '.php7' = 'php'; '.php8' = 'php'; '.pl' = 'perl'; '.pm' = 'perl'
    '.t' = 'perl'; '.pod' = 'perl'; '.lua' = 'lua'; '.r' = 'r'; '.rmd' = 'r'; '.jl' = 'julia'
    '.dart' = 'dart'; '.swift' = 'swift'; '.ex' = 'elixir'; '.exs' = 'elixir'; '.erl' = 'erlang'; '.hrl' = 'erlang'
    '.ml' = 'ocaml'; '.mli' = 'ocaml'; '.hs' = 'haskell'; '.lhs' = 'haskell'; '.clj' = 'clojure'; '.cljs' = 'clojure'
    '.edn' = 'edn'; '.vue' = 'vue'; '.svelte' = 'svelte'; '.astro' = 'astro'; '.m' = 'objective-c'; '.mm' = 'objective-cpp'
    '.asm' = 'assembly'; '.s' = 'assembly'; '.v' = 'verilog'; '.sv' = 'systemverilog'; '.svh' = 'systemverilog'; '.vhd' = 'vhdl'
    '.vhdl' = 'vhdl'; '.tex' = 'latex'; '.bib' = 'bibtex'; '.rst' = 'rst'; '.adoc' = 'asciidoc'; '.proto' = 'protobuf'
    '.thrift' = 'thrift'; '.avro' = 'avro'; '.tf' = 'terraform'; '.hcl' = 'hcl'; '.tfvars' = 'terraform'; '.dockerfile' = 'dockerfile'
    '.gradle' = 'gradle'; '.cmake' = 'cmake'; '.gitignore' = 'gitignore'; '.env' = 'dotenv'; '.envrc' = 'dotenv'; '.log' = 'log'
    '.csv' = 'csv'; '.tsv' = 'tsv'; '.ipynb' = 'jupyter'; '.rpy' = 'renpy'; '.gd' = 'gdscript'; '.gml' = 'gml'
    '.coffee' = 'coffeescript'; '.litcoffee' = 'coffeescript'; '.elm' = 'elm'; '.purs' = 'purescript'; '.res' = 'rescript'; '.zig' = 'zig'
    '.nim' = 'nim'; '.cr' = 'crystal'; '.vala' = 'vala'; '.d' = 'd'; '.pas' = 'pascal'; '.adb' = 'ada'
    '.ads' = 'ada'; '.scpt' = 'applescript'; '.ahk' = 'autohotkey'; '.vbs' = 'vbscript'; '.wsf' = 'wsf'; '.hta' = 'hta'
    '.rake' = 'ruby'; '.rakefile' = 'ruby'; '.gemfile' = 'ruby'; '.makefile' = 'makefile'; '.mk' = 'makefile'; '.csproj' = 'msbuild'
    '.sln' = 'solution'; '.vcxproj' = 'msbuild'; '.props' = 'msbuild'; '.targets' = 'msbuild'; '.pem' = 'pem'; '.key' = 'key'
    '.crt' = 'certificate'; '.cer' = 'certificate'; '.lock' = 'lock'; '.map' = 'sourcemap'; '.properties' = 'properties'; '.desktop' = 'desktop'
    '.service' = 'systemd'; '.timer' = 'systemd'; '.po' = 'gettext'; '.pot' = 'gettext'; '.plist' = 'plist'; '.storyboard' = 'storyboard'
    '.xib' = 'xib'; '.bicep' = 'bicep'; '.azcli' = 'azurecli'; '.nix' = 'nix'; '.star' = 'starlark'; '.bzl' = 'bazel'
    '.groovy' = 'groovy'; '.gvy' = 'groovy'; '.sol' = 'solidity'; '.vy' = 'vyper'; '.wasm' = 'webassembly'; '.wat' = 'webassembly'
    '.glsl' = 'glsl'; '.vert' = 'glsl'; '.frag' = 'glsl'; '.hlsl' = 'hlsl'; '.metal' = 'metal'; '.shader' = 'shader'
    '.twig' = 'twig'; '.jinja' = 'jinja'; '.j2' = 'jinja'; '.hbs' = 'handlebars'; '.ejs' = 'ejs'; '.pug' = 'pug'
    '.jade' = 'pug'; '.liquid' = 'liquid'; '.njk' = 'nunjucks'; '.mustache' = 'mustache'; '.haml' = 'haml'; '.slim' = 'slim'
    '.cshtml' = 'razor'; '.vbhtml' = 'razor'; '.aspx' = 'aspx'; '.ascx' = 'aspx'; '.jsp' = 'jsp'; '.jspx' = 'jsp'
    '.tag' = 'jsp'; '.cfm' = 'coldfusion'; '.cfc' = 'coldfusion'; '.tpl' = 'template'; '.tmpl' = 'template'; '.template' = 'template'
    '.inc' = 'include'; '.php_inc' = 'php'; '.bas' = 'basic'; '.cls' = 'class'; '.frm' = 'form'; '.lpr' = 'pascal'
    '.pp' = 'pascal'; '.dpr' = 'delphi'; '.dpk' = 'delphi'; '.f' = 'fortran'; '.f90' = 'fortran'; '.f95' = 'fortran'
    '.f03' = 'fortran'; '.cob' = 'cobol'; '.cbl' = 'cobol'; '.cpy' = 'cobol'; '.pro' = 'idlang'; '.mll' = 'ocaml'
    '.mly' = 'ocaml'; '.scm' = 'scheme'; '.ss' = 'scheme'; '.rkt' = 'racket'; '.lisp' = 'lisp'; '.cl' = 'lisp'
    '.el' = 'emacs-lisp'; '.factor' = 'factor'; '.forth' = 'forth'; '.tcl' = 'tcl'; '.tk' = 'tk'; '.awk' = 'awk'
    '.sed' = 'sed'; '.ps' = 'postscript'; '.eps' = 'postscript'; '.sty' = 'latex'; '.bst' = 'bibtex'; '.rest' = 'rst'
    '.org' = 'org'; '.muse' = 'muse'; '.creole' = 'creole'; '.textile' = 'textile'; '.mediawiki' = 'mediawiki'; '.wiki' = 'wiki'
    '.dot' = 'graphviz'; '.gv' = 'graphviz'; '.puml' = 'plantuml'; '.plantuml' = 'plantuml'; '.iuml' = 'plantuml'; '.mermaid' = 'mermaid'
    '.mmd' = 'mermaid'; '.bpmn' = 'bpmn'; '.uml' = 'uml'; '.xmi' = 'xmi'; '.ecore' = 'ecore'; '.uml2' = 'uml'
    '.fxml' = 'fxml'; '.jfx' = 'javafx'; '.wxs' = 'wxs'; '.rc' = 'resource'; '.resx' = 'resx'; '.ico' = 'icon'
    '.cur' = 'cursor'; '.ani' = 'animated-cursor'; '.bmp' = 'bmp'; '.gif' = 'gif'; '.png' = 'png'; '.jpg' = 'jpeg'
    '.jpeg' = 'jpeg'; '.jfif' = 'jpeg'; '.tif' = 'tiff'; '.tiff' = 'tiff'; '.webp' = 'webp'; '.avif' = 'avif'
    '.heic' = 'heic'; '.heif' = 'heif'; '.psd' = 'photoshop'; '.ai' = 'illustrator'; '.sketch' = 'sketch'; '.fig' = 'figma'
    '.mp4' = 'mp4'; '.webm' = 'webm'; '.mkv' = 'matroska'; '.avi' = 'avi'; '.mov' = 'quicktime'; '.wmv' = 'wmv'
    '.flv' = 'flv'; '.m4v' = 'm4v'; '.mpg' = 'mpeg'; '.mpeg' = 'mpeg'; '.mp3' = 'mp3'; '.wav' = 'wav'
    '.flac' = 'flac'; '.aac' = 'aac'; '.ogg' = 'ogg'; '.oga' = 'ogg'; '.m4a' = 'm4a'; '.wma' = 'wma'
    '.opus' = 'opus'; '.zip' = 'zip'; '.tar' = 'tar'; '.gz' = 'gzip'; '.tgz' = 'gzip'; '.bz2' = 'bzip2'
    '.xz' = 'xz'; '.zst' = 'zstd'; '.lz4' = 'lz4'; '.7z' = '7z'; '.rar' = 'rar'; '.jar' = 'java-archive'
    '.war' = 'java-archive'; '.ear' = 'java-archive'; '.whl' = 'python-wheel'; '.egg' = 'python-egg'; '.exe' = 'executable'; '.msi' = 'msi'
    '.dll' = 'dll'; '.so' = 'shared-object'; '.dylib' = 'dylib'; '.deb' = 'debian'; '.rpm' = 'rpm'; '.pkg' = 'package'
    '.dmg' = 'dmg'; '.app' = 'app'; '.ipa' = 'ipa'; '.apk' = 'android'; '.aab' = 'android'; '.ttf' = 'truetype'
    '.otf' = 'opentype'; '.woff' = 'woff'; '.woff2' = 'woff2'; '.eot' = 'eot'; '.db' = 'database'; '.sqlite' = 'sqlite'
    '.sqlite3' = 'sqlite'; '.parquet' = 'parquet'; '.feather' = 'feather'; '.arrow' = 'arrow'; '.orc' = 'orc'; '.blend' = 'blender'
    '.fbx' = 'fbx'; '.gltf' = 'gltf'; '.glb' = 'gltf'; '.dae' = 'collada'; '.obj' = 'obj'; '.mtl' = 'mtl'
    '.usd' = 'usd'; '.usda' = 'usd'; '.usdc' = 'usd'; '.usdz' = 'usd'; '.abc' = 'alembic'; '.vdb' = 'openvdb'
    '.dng' = 'dng'; '.cr2' = 'cr2'; '.cr3' = 'cr3'; '.nef' = 'nef'; '.arw' = 'arw'; '.orf' = 'orf'
    '.rw2' = 'rw2'; '.pef' = 'pef'; '.raf' = 'raf'; '.raw' = 'raw'; '.xmp' = 'xmp'; '.icc' = 'icc'
    '.icm' = 'icm'; '.mid' = 'midi'; '.midi' = 'midi'; '.kar' = 'midi'; '.m3u' = 'm3u'; '.m3u8' = 'm3u8'
    '.pls' = 'pls'; '.xspf' = 'xspf'; '.cue' = 'cue'; '.iso' = 'iso'; '.img' = 'img'; '.pak' = 'pak'
    '.resource' = 'resource'; '.assets' = 'assets'; '.bc' = 'llvm'; '.ll' = 'llvm'; '.class' = 'java-class'; '.pyc' = 'python-bytecode'
    '.pyd' = 'python-extension'; '.o' = 'object'; '.a' = 'static-lib'; '.lib' = 'static-lib'; '.pdb' = 'pdb'; '.ilk' = 'ilk'
    '.exp' = 'export'; '.idb' = 'idb'; '.sbr' = 'sbr'; '.bsc' = 'bsc'; '.tlb' = 'typelibrary'; '.ocx' = 'activex'
    '.ax' = 'ax'; '.cpl' = 'cpl'; '.drv' = 'driver'; '.sys' = 'system'; '.vxd' = 'vxd'; '.cab' = 'cab'
    '.msix' = 'msix'; '.appx' = 'appx'; '.snap' = 'snap'; '.flatpak' = 'flatpak'; '.appimage' = 'appimage'; '.gem' = 'gem'
    '.rbc' = 'ruby-compiled'; '.beam' = 'beam'; '.ez' = 'erlang-archive'; '.cmo' = 'ocaml-object'; '.cmx' = 'ocaml-object'; '.cma' = 'ocaml-library'
    '.cmxa' = 'ocaml-library'; '.cmi' = 'ocaml-interface'; '.cmt' = 'ocaml-typed'; '.cmti' = 'ocaml-typed'; '.annot' = 'ocaml-annot'; '.hi' = 'haskell-interface'
    '.dyn_o' = 'haskell-object'; '.dyn_hi' = 'haskell-interface'; '.rlib' = 'rust-library'; '.rmeta' = 'rust-metadata'; '.ali' = 'ada-library'; '.nimble' = 'nimble'
    '.nims' = 'nims'; '.crc' = 'crystal'; '.rockspec' = 'rockspec'; '.podspec' = 'podspec'; '.podspec.json' = 'podspec'; '.fsproj' = 'msbuild'
    '.vbproj' = 'msbuild'; '.qmake' = 'qmake'; '.pri' = 'qmake'; '.sbt' = 'sbt'; '.mill' = 'mill'; '.cabal' = 'cabal'
    '.stack' = 'stack'; '.opam' = 'opam'; '.dune' = 'dune'; '.dune-project' = 'dune'; '.bazel' = 'bazel'; '.flake' = 'nix'
    '.flake.lock' = 'nix'; '.tfstate' = 'terraform'; '.nomad' = 'nomad'; '.vault' = 'vault'; '.avdl' = 'avro'; '.fbs' = 'flatbuffers'
    '.capnp' = 'capnproto'; '.graphqls' = 'graphql'; '.wgsl' = 'wgsl'; '.spv' = 'spirv'; '.spirv' = 'spirv'; '.dxil' = 'dxil'
    '.dxo' = 'dxo'; '.cso' = 'cso'; '.cg' = 'cg'; '.geom' = 'glsl'; '.tesc' = 'glsl'; '.tese' = 'glsl'
    '.comp' = 'glsl'; '.mesh' = 'mesh'; '.task' = 'task'; '.cginc' = 'cginc'; '.hlslinc' = 'hlslinc'; '.gdshader' = 'gdshader'
    '.gdshaderinc' = 'gdshaderinc'; '.tscn' = 'godot'; '.tres' = 'godot'; '.import' = 'godot'; '.gdns' = 'gdscript'; '.gdnlib' = 'godot'
    '.yy' = 'gamemaker'; '.yyp' = 'gamemaker'; '.gmlp' = 'gamemaker'; '.rpyc' = 'renpy'; '.rpa' = 'renpy'; '.love' = 'love2d'
    '.love.conf' = 'love2d'; '.uc' = 'unreal'; '.ucx' = 'unreal'; '.uasset' = 'unreal'; '.umap' = 'unreal'; '.upk' = 'unreal'
    '.blend1' = 'blender'; '.ma' = 'maya'; '.mb' = 'maya'; '.mel' = 'maya'; '.max' = '3dsmax'; '.c4d' = 'cinema4d'
    '.hip' = 'houdini'; '.hiplc' = 'houdini'; '.hou' = 'houdini'; '.nk' = 'nuke'; '.gizmo' = 'nuke'; '.drp' = 'davinci'
    '.drx' = 'davinci'; '.aep' = 'aftereffects'; '.prproj' = 'premiere'; '.psb' = 'photoshop'; '.indd' = 'indesign'; '.idml' = 'indesign'
    '.xd' = 'adobe-xd'; '.afdesign' = 'affinity'; '.afphoto' = 'affinity'; '.afpub' = 'affinity'; '.kra' = 'krita'; '.ora' = 'openraster'
    '.xcf' = 'gimp'; '.cdr' = 'coreldraw'; '.wmf' = 'wmf'; '.emf' = 'emf'; '.ttc' = 'truetype-collection'; '.pfb' = 'pfb'
    '.pfa' = 'pfa'; '.bdf' = 'bdf'; '.pcf' = 'pcf'; '.afm' = 'afm'; '.tfm' = 'tfm'; '.vf' = 'vf'
    '.sfd' = 'sfd'; '.ufont' = 'ufont'; '.dfont' = 'dfont'; '.3ds' = '3ds'; '.ply' = 'ply'; '.stl' = 'stl'
    '.off' = 'off'; '.xyz' = 'xyz'; '.pts' = 'pts'; '.asc' = 'asc'; '.bgeo' = 'bgeo'; '.nc' = 'netcdf'
    '.h5' = 'hdf5'; '.hdf5' = 'hdf5'; '.mat' = 'matlab'; '.oct' = 'octave'; '.sage' = 'sage'; '.sobj' = 'sage'
    '.mlx' = 'matlab'; '.qmd' = 'quarto'; '.dtx' = 'latex'; '.ins' = 'latex'; '.ltx' = 'latex'; '.ctx' = 'latex'
    '.mf' = 'metapost'; '.mp' = 'metapost'; '.dvi' = 'dvi'; '.xdv' = 'xdvipdfmx'; '.epsf' = 'postscript'; '.pdf' = 'pdf'
    '.rtf' = 'rtf'; '.doc' = 'doc'; '.docx' = 'docx'; '.odt' = 'odt'; '.ods' = 'ods'; '.odp' = 'odp'
    '.pages' = 'pages'; '.numbers' = 'numbers'; '.epub' = 'epub'; '.mobi' = 'mobi'; '.azw' = 'azw'; '.azw3' = 'azw3'
    '.fb2' = 'fb2'; '.lit' = 'lit'; '.texi' = 'texinfo'; '.info' = 'info'; '.man' = 'man'; '.nroff' = 'nroff'
    '.troff' = 'troff'; '.groff' = 'groff'; '.me' = 'me'; '.ms' = 'ms'; '.rdoc' = 'rdoc'; '.yardoc' = 'yard'
    '.yardopts' = 'yard'; '.sdoc' = 'sdoc'; '.asciidoc' = 'asciidoc'; '.mdown' = 'markdown'; '.mkd' = 'markdown'; '.mkdn' = 'markdown'
    '.mdwn' = 'markdown'; '.text' = 'text'; '.txt' = 'text'; '.nfo' = 'nfo'; '.diz' = 'diz'; '.readme' = 'readme'
    '.license' = 'license'; '.licence' = 'license'; '.changelog' = 'changelog'; '.authors' = 'authors'; '.contributors' = 'contributors'; '.copying' = 'copying'
    '.copyright' = 'copyright'; '.notice' = 'notice'; '.todo' = 'todo'; '.hack' = 'hack'; '.fixme' = 'fixme'; '.xxx' = 'xxx'
    '.note' = 'note'; '.notes' = 'notes'; '.env.local' = 'dotenv'; '.env.development' = 'dotenv'; '.env.production' = 'dotenv'; '.env.test' = 'dotenv'
    '.env.example' = 'dotenv'; '.env.sample' = 'dotenv'; '.env.template' = 'dotenv'; '.editorconfig' = 'editorconfig'; '.prettierrc' = 'prettier'; '.prettierrc.js' = 'prettier'
    '.prettierrc.json' = 'prettier'; '.prettierrc.yml' = 'prettier'; '.eslintrc' = 'eslint'; '.eslintrc.js' = 'eslint'; '.eslintrc.json' = 'eslint'; '.eslintrc.yml' = 'eslint'
    '.babelrc' = 'babel'; '.babelrc.js' = 'babel'; '.babelrc.json' = 'babel'; '.npmrc' = 'npm'; '.yarnrc' = 'yarn'; '.yarnrc.yml' = 'yarn'
    '.nvmrc' = 'nvm'; '.node-version' = 'node-version'; '.python-version' = 'python-version'; '.ruby-version' = 'ruby-version'; '.java-version' = 'java-version'; '.sdkmanrc' = 'sdkman'
    '.tool-versions' = 'asdf'; '.flake8' = 'flake8'; '.pylintrc' = 'pylint'; '.mypy.ini' = 'mypy'; '.setup.cfg' = 'setuptools'; '.pipfile' = 'pipfile'
    '.pipfile.lock' = 'pipfile'; '.stylelintrc' = 'stylelint'; '.stylelintignore' = 'stylelint'; '.commitlintrc' = 'commitlint'; '.huskyrc' = 'husky'; '.lintstagedrc' = 'lint-staged'
    '.czrc' = 'commitizen'; '.standardrc' = 'standard'; '.xo-config' = 'xo'; '.travis.yml' = 'travis'; '.appveyor.yml' = 'appveyor'; '.gitlab-ci.yml' = 'gitlab-ci'
    '.circleci' = 'circleci'; '.drone.yml' = 'drone'; '.woodpecker.yml' = 'woodpecker'; '.buildkite' = 'buildkite'; '.semaphore' = 'semaphore'; '.codeship' = 'codeship'
    '.shippable' = 'shippable'; '.gocd' = 'gocd'; '.teamcity' = 'teamcity'; '.pre-commit-config.yaml' = 'pre-commit'; '.pre-commit-hooks.yaml' = 'pre-commit'; 'jenkinsfile' = 'jenkins'
    'azure-pipelines.yml' = 'azure-pipelines'; 'dockerfile' = 'dockerfile'; 'containerfile' = 'dockerfile'; 'makefile' = 'makefile'; 'gnumakefile' = 'makefile'; 'rakefile' = 'ruby'
    'gemfile' = 'ruby'; 'brewfile' = 'ruby'; 'vagrantfile' = 'vagrant'; 'procfile' = 'procfile'; 'cname' = 'cname'; 'codeowners' = 'codeowners'
    'maintainers' = 'maintainers'; 'security.md' = 'markdown'; 'contributing.md' = 'markdown'; 'readme.md' = 'markdown'; 'license.md' = 'markdown'; 'licence.md' = 'markdown'
    'changelog.md' = 'markdown'; 'authors.md' = 'markdown'; '.gitattributes' = 'gitattributes'; '.gitmodules' = 'gitmodules'; '.gitkeep' = 'gitkeep'; '.hgignore' = 'hgignore'
    '.hgtags' = 'hgtags'; '.dockerignore' = 'dockerignore'; '.npmignore' = 'npmignore'; '.eslintignore' = 'eslintignore'; '.prettierignore' = 'prettierignore'; '.gitconfig' = 'gitconfig'
    '.mailmap' = 'mailmap'; '.bashrc' = 'shell'; '.zshrc' = 'shell'; '.profile' = 'shell'; '.bash_profile' = 'shell'; '.bash_login' = 'shell'
    '.bash_logout' = 'shell'; '.inputrc' = 'inputrc'; '.screenrc' = 'screenrc'; '.tmux.conf' = 'tmux'; '.vimrc' = 'vim'; '.gvimrc' = 'vim'
    '.nvimrc' = 'neovim'; '.ideavimrc' = 'vim'; '.emacs' = 'emacs-lisp'; '.emacs.el' = 'emacs-lisp'; '.nanorc' = 'nano'; '.mkrc' = 'mkrc'
    '.gitpod.yml' = 'gitpod'; '.gitpod.dockerfile' = 'dockerfile'
}

function Get-DualTimestamp {
    $now = Get-Date
    $inv = [System.Globalization.CultureInfo]::InvariantCulture
    $utc5 = $now.ToUniversalTime().AddHours(-5).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-5'
    $utc4 = $now.ToUniversalTime().AddHours(-4).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC-4'
    $utc7 = $now.ToUniversalTime().AddHours(7).ToString('yyyy-MM-dd HH:mm:ss', $inv) + ' UTC+7'
    return @{
        utc_minus_5 = $utc5
        utc_minus_4 = $utc4
        utc_plus_7  = $utc7
        iso         = $now.ToUniversalTime().ToString('o', $inv)
        epoch       = [string][double]::Parse($now.ToUniversalTime().Subtract([datetime]'1970-01-01').TotalSeconds.ToString(), $inv)
    }
}

function Write-InvLog {
    param([string]$Level, [string]$Message)
    $ts = Get-DualTimestamp
    $line = '[' + $ts.utc_plus_7 + '] [' + $ts.utc_minus_5 + '] [' + $ts.utc_minus_4 + '] [' + $Level + '] ' + $Message
    if (-not $Quiet) {
        switch ($Level) {
            'ERROR' { Write-Host $line -ForegroundColor Red }
            'WARN' { Write-Host $line -ForegroundColor Yellow }
            'OK' { Write-Host $line -ForegroundColor Green }
            default { Write-Host $line -ForegroundColor Cyan }
        }
    }
    $dir = Split-Path $LogFile -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    if (-not (Test-Path $LogFile)) {
        [System.IO.File]::WriteAllText($LogFile, '', [System.Text.UTF8Encoding]::new($false))
    }
    [System.IO.File]::AppendAllText($LogFile, $line + "`r`n", [System.Text.UTF8Encoding]::new($false))
}

function Save-InvState {
    param($State)
    $dir = Split-Path $StateFile -Parent
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $json = $State | ConvertTo-Json -Depth 8
    [System.IO.File]::WriteAllText($StateFile, $json, [System.Text.UTF8Encoding]::new($false))
}

function Read-InvState {
    if (Test-Path $StateFile) {
        try { return Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json } catch { return $null }
    }
    return $null
}

function Get-ExtensionKey {
    param([string]$Name, [string]$Ext)
    $n = [System.IO.Path]::GetFileName($Name)
    if ($n -match '\.d\.ts$') { return '.d.ts' }
    if ($n -match '\.min\.(js|css)$') { return $(if ($n.EndsWith('.min.js')) { '.min.js' } else { '.min.css' }) }
    if ($n -match '\.test\.(js|ts|jsx|tsx)$') { return '.test.js' }
    if ($n -match '\.spec\.(js|ts|jsx|tsx)$') { return '.spec.js' }
    if ($n -match '\.stories\.(js|ts|jsx|tsx)$') { return '.stories.js' }
    if ([string]::IsNullOrEmpty($Ext)) {
        $lower = $n.ToLowerInvariant()
        if ($lower -in @('makefile', 'gnumakefile', 'dockerfile', 'containerfile', 'vagrantfile', 'rakefile', 'gemfile', 'brewfile', 'jenkinsfile', 'procfile')) {
            return '.' + $lower
        }
        return ''
    }
    if (-not $Ext.StartsWith('.')) { $Ext = '.' + $Ext }
    return $Ext.ToLowerInvariant()
}

function Get-Language {
    param([string]$ExtKey, [string]$FileName)
    if ($LangMap.Contains($ExtKey)) { return $LangMap[$ExtKey] }
    $n = $FileName.ToLowerInvariant()
    if ($LangMap.Contains($n)) { return $LangMap[$n] }
    if ([string]::IsNullOrEmpty($ExtKey)) { return 'unknown' }
    return 'other'
}

function Test-ExcludedPath {
    param([string]$RelPath, [string]$Name)
    $parts = $RelPath -replace '\\', '/' -split '/'
    foreach ($p in $parts) {
        if ([string]::IsNullOrWhiteSpace($p)) { continue }
        if ($ExcludeDirs.Contains($p)) { return $true }
    }
    if ($ExcludeSuffixes.Contains([System.IO.Path]::GetExtension($Name))) { return $true }
    if (-not $IncludeExcluded) {
        $base = [System.IO.Path]::GetFileName($Name)
        if ($base -match '\.partial(-\d+)?$') { return $true }
    }
    return $false
}

function Test-IsTextFile {
    param([string]$FullPath, [string]$ExtKey)
    if ($TextExt.Contains($ExtKey)) { return $true }
    try {
        $fs = [System.IO.File]::OpenRead($FullPath)
        try {
            $buf = New-Object byte[] 512
            $read = $fs.Read($buf, 0, $buf.Length)
            for ($i = 0; $i -lt $read; $i++) {
                if ($buf[$i] -eq 0) { return $false }
            }
            return $true
        } finally { $fs.Dispose() }
    } catch { return $false }
}

function Get-Sha256 {
    param([string]$FullPath)
    try {
        $sha = [System.Security.Cryptography.SHA256]::Create()
        $fs = [System.IO.File]::OpenRead($FullPath)
        try {
            $hash = $sha.ComputeHash($fs)
            return ([System.BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant()
        } finally { $fs.Dispose(); $sha.Dispose() }
    } catch { return $null }
}

function Get-FileRecords {
    $records = [System.Collections.Generic.List[object]]::new()
    $stack = [System.Collections.Generic.Stack[object]]::new()
    $stack.Push(@{ Dir = $ProjectRoot; Rel = '' })
    $inv = [System.Globalization.CultureInfo]::InvariantCulture

    while ($stack.Count -gt 0) {
        $frame = $stack.Pop()
        $dir = $frame.Dir
        $relBase = $frame.Rel
        try {
            $entries = [System.IO.Directory]::EnumerateFileSystemEntries($dir)
        } catch {
            Write-InvLog 'WARN' ("skip dir: " + $dir + ' — ' + $_.Exception.Message)
            continue
        }
        foreach ($entry in $entries) {
            $name = [System.IO.Path]::GetFileName($entry)
            $rel = if ([string]::IsNullOrEmpty($relBase)) { $name } else { $relBase + '/' + $name }
            $isDir = [System.IO.Directory]::Exists($entry)
            if ($isDir) {
                if (Test-ExcludedPath $rel $name) { continue }
                $stack.Push(@{ Dir = $entry; Rel = $rel })
                continue
            }
            if (-not [System.IO.File]::Exists($entry)) { continue }
            if (Test-ExcludedPath $rel $name) { continue }
            try {
                $fi = [System.IO.FileInfo]::new($entry)
                $mtime = $fi.LastWriteTimeUtc
                $extRaw = $fi.Extension
                $extKey = Get-ExtensionKey -Name $name -Ext $extRaw
                $isText = Test-IsTextFile -FullPath $entry -ExtKey $extKey
                $lang = Get-Language -ExtKey $extKey -FileName $name
                $lineCount = $null
                if ($isText) {
                    try {
                        $text = [System.IO.File]::ReadAllText($entry, [System.Text.UTF8Encoding]::new($false, $true))
                        # Count real lines: a trailing newline at EOF does not start a new line,
                        # so "matches + 1" over-counted by one for nearly every
                        # POSIX text file. Only add 1 when the file does not end
                        # with a newline.
                        $nlCount = ([regex]::Matches($text, "`n")).Count
                        $lineCount = if ($text.Length -eq 0) { 0 } elseif ($text.EndsWith("`n")) { $nlCount } else { $nlCount + 1 }
                        if ($text.Length -eq 0) { $lineCount = 0 }
                    } catch {
                        try {
                            $text = [System.IO.File]::ReadAllText($entry)
                            # Count real lines: a trailing newline at EOF does not start a new line,
                        # so "matches + 1" over-counted by one for nearly every
                        # POSIX text file. Only add 1 when the file does not end
                        # with a newline.
                        $nlCount = ([regex]::Matches($text, "`n")).Count
                        $lineCount = if ($text.Length -eq 0) { 0 } elseif ($text.EndsWith("`n")) { $nlCount } else { $nlCount + 1 }
                        } catch { $lineCount = $null }
                    }
                }
                $sha = $null
                if ($Hash) { $sha = Get-Sha256 -FullPath $entry }

                $rec = [ordered]@{
                    relative_path          = $rel
                    absolute_path          = $entry
                    size_bytes             = [long]$fi.Length
                    modified_utc           = $mtime.ToString('yyyy-MM-dd HH:mm:ss', $inv)
                    modified_utc_minus_5   = $mtime.AddHours(-5).ToString('yyyy-MM-dd HH:mm:ss', $inv)
                    modified_utc_minus_4   = $mtime.AddHours(-4).ToString('yyyy-MM-dd HH:mm:ss', $inv)
                    modified_utc_plus_7    = $mtime.AddHours(7).ToString('yyyy-MM-dd HH:mm:ss', $inv)
                    extension              = $extKey
                    language               = $lang
                    is_text                = [bool]$isText
                    line_count             = $lineCount
                }
                if ($Hash) { $rec['sha256'] = $sha }
                $records.Add([pscustomobject]$rec)
            } catch {
                Write-InvLog 'WARN' ("skip file: " + $rel + ' — ' + $_.Exception.Message)
            }
        }
    }
    return $records
}

function Write-InventoryJson {
    param($Inventory, [string]$OutPath)
    $json = $Inventory | ConvertTo-Json -Depth 6
    [System.IO.File]::WriteAllText($OutPath, $json, [System.Text.UTF8Encoding]::new($false))
}

function Write-InventoryCsv {
    param($Inventory, [string]$OutPath)
    $fields = @(
        'relative_path', 'size_bytes', 'modified_utc', 'modified_utc_minus_5',
        'modified_utc_minus_4', 'modified_utc_plus_7', 'extension', 'language',
        'is_text', 'line_count'
    )
    if ($Inventory.files.Count -gt 0 -and $Inventory.files[0].PSObject.Properties.Name -contains 'sha256') {
        $fields += 'sha256'
    }
    $sb = [System.Text.StringBuilder]::new()
    [void]$sb.AppendLine('# scan_time_utc=' + $Inventory.meta.scan_time_utc)
    [void]$sb.AppendLine('# scan_time_utc_minus_5=' + $Inventory.meta.scan_time_utc_minus_5)
    [void]$sb.AppendLine('# scan_time_utc_minus_4=' + $Inventory.meta.scan_time_utc_minus_4)
    [void]$sb.AppendLine('# scan_time_utc_plus_7=' + $Inventory.meta.scan_time_utc_plus_7)
    [void]$sb.AppendLine('# file_count=' + $Inventory.meta.file_count)
    [void]$sb.AppendLine(($fields -join ','))
    foreach ($rec in $Inventory.files) {
        $vals = foreach ($f in $fields) {
            $v = $rec.$f
            if ($null -eq $v) { $v = '' }
            $s = [string]$v
            if ($s -match '[,"\r\n]') { '"' + ($s -replace '"', '""') + '"' } else { $s }
        }
        [void]$sb.AppendLine(($vals -join ','))
    }
    [System.IO.File]::WriteAllText($OutPath, $sb.ToString(), [System.Text.UTF8Encoding]::new($false))
}

function Write-InventoryMarkdown {
    param($Inventory, [string]$OutPath)
    $meta = $Inventory.meta
    $lines = [System.Collections.Generic.List[string]]::new()
    $lines.Add('# File Inventory — Airflow Migration Project (GS+PS1)')
    $lines.Add('')
    $lines.Add('- **Scan time (UTC):**     ' + $meta.scan_time_utc)
    $lines.Add('- **Scan time (UTC-5):**   ' + $meta.scan_time_utc_minus_5)
    $lines.Add('- **Scan time (UTC-4):**   ' + $meta.scan_time_utc_minus_4)
    $lines.Add('- **Scan time (UTC+7):**   ' + $meta.scan_time_utc_plus_7)
    $lines.Add('- **Epoch:**               ' + $meta.scan_epoch)
    $lines.Add('- **Project root:**        `' + $meta.project_root + '`')
    $lines.Add('- **File count:**          ' + $meta.file_count)
    $lines.Add('- **Total size (bytes):**  ' + $meta.total_size_bytes)
    $lines.Add('- **Language mode:**       English (`en`)')
    $lines.Add('- **Timezones:**           UTC-5, UTC-4, UTC+7')
    $lines.Add('- **Tool:**                gs_inventory.ps1 (GS+PS1 v2)')
    $lines.Add('')
    $lines.Add('## Files')
    $lines.Add('')
    $lines.Add('| # | Relative Path | Size (bytes) | Modified (UTC) | Modified (UTC-5) | Modified (UTC-4) | Modified (UTC+7) | Ext | Lang | Text | Lines |')
    $lines.Add('|---|---------------|--------------|----------------|------------------|------------------|------------------|-----|------|------|-------|')
    $i = 0
    foreach ($rec in $Inventory.files) {
        $i++
        $lines.Add(('| ' + $i + ' | `' + $rec.relative_path + '` | ' + $rec.size_bytes + ' | ' +
            $rec.modified_utc + ' | ' + $rec.modified_utc_minus_5 + ' | ' +
            $rec.modified_utc_minus_4 + ' | ' + $rec.modified_utc_plus_7 + ' | ' +
            $(if ($rec.extension) { $rec.extension } else { '-' }) + ' | ' +
            $rec.language + ' | ' + $(if ($rec.is_text) { 'yes' } else { 'no' }) + ' | ' +
            $(if ($null -ne $rec.line_count) { $rec.line_count } else { '-' }) + ' |'))
    }
    $lines.Add('')
    [System.IO.File]::WriteAllLines($OutPath, $lines, [System.Text.UTF8Encoding]::new($false))
}

function Get-LanguageAggregate {
    param($Records)
    $map = @{}
    foreach ($r in $Records) {
        $k = if ([string]::IsNullOrWhiteSpace($r.language)) { 'unknown' } else { $r.language }
        if ($map.ContainsKey($k)) { $map[$k]++ } else { $map[$k] = 1 }
    }
    $map.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object {
        [pscustomobject]@{ language = $_.Key; count = $_.Value }
    }
}

function Get-ExtensionAggregate {
    param($Records)
    $map = @{}
    foreach ($r in $Records) {
        $k = if ([string]::IsNullOrWhiteSpace($r.extension)) { '(none)' } else { $r.extension }
        if ($map.ContainsKey($k)) { $map[$k]++ } else { $map[$k] = 1 }
    }
    $map.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object {
        [pscustomobject]@{ ext = $_.Key; count = $_.Value }
    }
}

function Invoke-InvScan {
    Write-InvLog 'INFO' ("scan start mode=$Mode root=$ProjectRoot hash=$Hash include_excluded=$IncludeExcluded")
    $sw = [System.Diagnostics.Stopwatch]::StartNew()
    $records = Get-FileRecords
    $sw.Stop()
    $records = $records | Sort-Object relative_path
    $ts = Get-DualTimestamp
    $totalSize = ($records | Measure-Object -Property size_bytes -Sum).Sum
    if ($null -eq $totalSize) { $totalSize = 0 }
    $textCount = @($records | Where-Object { $_.is_text }).Count
    $binCount = $records.Count - $textCount

    $meta = [ordered]@{
        scan_time_utc         = $ts.iso.Substring(0, 19).Replace('T', ' ')
        scan_time_utc_minus_5 = ($ts.utc_minus_5 -replace ' UTC-5$', '')
        scan_time_utc_minus_4 = ($ts.utc_minus_4 -replace ' UTC-4$', '')
        scan_time_utc_plus_7  = ($ts.utc_plus_7 -replace ' UTC\+7$', '')
        scan_epoch            = $ts.epoch
        project_root          = $ProjectRoot
        file_count            = $records.Count
        total_size_bytes      = [long]$totalSize
        language_mode         = 'en'
        supported_timezones   = @('UTC-5', 'UTC-4', 'UTC+7')
        tool                  = 'gs_inventory.ps1'
        tool_version          = '2.0'
        hash_mode             = [bool]$Hash
        include_excluded      = [bool]$IncludeExcluded
        scan_duration_ms      = [int]$sw.ElapsedMilliseconds
        text_files            = $textCount
        binary_files          = $binCount
    }

    $languages = @(Get-LanguageAggregate -Records $records)
    $extensions = @(Get-ExtensionAggregate -Records $records)

    $inventory = [ordered]@{
        meta       = [pscustomobject]$meta
        languages  = $languages
        extensions = $extensions
        files      = @($records)
    }

    Write-InventoryJson $inventory $JsonOut
    Write-InventoryCsv $inventory $CsvOut
    Write-InventoryMarkdown $inventory $MdOut

    Write-InvLog 'OK' ("scan done files=" + $records.Count + " bytes=" + $totalSize + " ms=" + $sw.ElapsedMilliseconds)
    Write-InvLog 'OK' ("wrote " + $JsonOut)
    Write-InvLog 'OK' ("wrote " + $CsvOut)
    Write-InvLog 'OK' ("wrote " + $MdOut)

    $state = [pscustomobject]@{
        mode         = $Mode
        ok           = $true
        file_count   = $records.Count
        total_size   = [long]$totalSize
        text_files   = $textCount
        binary_files = $binCount
        languages    = $languages.Count
        extensions   = $extensions.Count
        top_language = $(if ($languages.Count -gt 0) { $languages[0].language } else { '' })
        top_ext      = $(if ($extensions.Count -gt 0) { $extensions[0].ext } else { '' })
        hash         = [bool]$Hash
        duration_ms  = [int]$sw.ElapsedMilliseconds
        outputs      = @($JsonOut, $CsvOut, $MdOut)
        dual_time    = $ts
    }
    Save-InvState $state
    return $state
}

function Get-InvStatus {
    $state = Read-InvState
    $jsonOk = Test-Path $JsonOut
    $csvOk = Test-Path $CsvOut
    $mdOk = Test-Path $MdOut
    $meta = $null
    if ($jsonOk) {
        try {
            $raw = Get-Content -LiteralPath $JsonOut -Raw
            $meta = ($raw | ConvertFrom-Json).meta
        } catch { }
    }
    return [pscustomobject]@{
        mode        = 'status'
        ok          = $true
        has_json    = $jsonOk
        has_csv     = $csvOk
        has_md      = $mdOk
        json_path   = $JsonOut
        state       = $state
        meta        = $meta
        dual_time   = Get-DualTimestamp
        tool        = 'gs_inventory.ps1'
        tool_version = '2.0'
    }
}

Write-InvLog 'INFO' "GS+PS1 inventory start mode=$Mode hash=$Hash"
try {
    switch ($Mode) {
        'status' {
            $result = Get-InvStatus
        }
        { $_ -in @('scan', 'rebuild', 'all') } {
            $result = Invoke-InvScan
            if ($Mode -eq 'all') {
                $status = Get-InvStatus
                $result = [pscustomobject]@{ scan = $result; status = $status; ok = $true }
            }
        }
        default {
            throw "invalid mode: $Mode"
        }
    }
    if (-not $Quiet) {
        Write-InvLog 'INFO' ("inventory finished ok=" + $result.ok)
    }
    if ($Mode -ne 'status' -and -not $result.ok) { exit 1 }
    exit 0
} catch {
    Write-InvLog 'ERROR' $_.Exception.Message
    try {
        Save-InvState ([pscustomobject]@{
            mode = $Mode; ok = $false
            error = $_.Exception.Message; dual_time = Get-DualTimestamp
        })
    } catch { }
    exit 1
}
