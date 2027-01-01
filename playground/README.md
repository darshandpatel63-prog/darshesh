# દર્શેશ પ્લેબૉક્સ (બ્રાઉઝર)

આ પેજ બ્રાઉઝરમાં જ દર્શેશ કોડ ચલાવે છે — ઇન્ટરનેટ, સર્વર કે ઇન્સ્ટોલ કંઈ જરૂરી નથી.

## કેવી રીતે ખોલવું

1. `playground/index.html` ફાઇલ પર ડબલ-ક્લિક કરો.
2. ફાઇલ ખૂલશે, અને તરત જ કોડ લખી શકાશે.

બસ. બીજું કંઈ કરવાનું નથી.

## શું શકાય

- કોડ લખો, પછી **ચલાવો** દબાવો — આઉટપુટ નીચે દેખાશે.
- **ચકાસો** દબાવો — ભૂલો બધી એક જ વારમાં દેખાશે (લીટી નંબર સાથે).
- **ફરી વાંચો** દબાવો — આખી ફાઇલ ફરી વંચાય છે અને કેટલી લીટી કેશમાંથી આવી તે દેખાય.
- ઉપરના યાદીમાંથી ત્રણ ઉદાહરણ પૈકી એક પસંદ કરી શકાય.
- `Ctrl + Enter` દબાવવાથી પણ કોડ ચાલે છે.

## ફાઇલો

| ફાઇલ | કામ |
|---|---|
| `index.html` | પેજ |
| `style.css` | દેખાવ |
| `app.js` | બટન અને આઉટપુટનું કામ |
| `darshesh-core.js` | ભાષાનું યંત્ર — જોડેલી ફાઇલ (નીચે `src/` માંથી બને) |
| `src/` | યંત્રના ભાગ: `lexer.js`, `parser.js`, `engine.js`, `compiler.js`, `vm.js`, `api.js` |
| `examples.js` | ઉદાહરણના પ્રોગ્રામ |
| `tests/test_core.mjs` | યંત્રની 14 ચકાસણી (Node થી) |
| `tests/parity.py` | Python અને JS યંત્ર સરખું આઉટપુટ આપે છે તે ચકાસે |
| `tests/test_ui.mjs` | પેજના બટન અને પેનલ (સાદા DOM નકલ સાથે) |
| `build.py` | `src/*.js` ને `darshesh-core.js` માં જોડે |

`darshesh-core.js` હાથે ન બદલો — `src/` માં બદલો, પછી `python3 playground/build.py` ચલાવો.

## ટેસ્ટ ચલાવવા

```bash
node playground/tests/test_core.mjs     # 14/14
node playground/tests/test_ui.mjs       # 9/9 — બટન, આઉટપુટ, ભૂલ પેનલ
python3 playground/tests/parity.py      # 22/22 Python સાથે સરખા
python3 -m unittest discover -s tests   # Python યંત્રના 31 ટેસ્ટ
```

દરેક કેસ `PASS` કે `FAIL` છાપશે; બધું પાસ થાય તો અંતે `OK` આવશે.
