# Open Beauty Facts 데이터 라이선스 안내

> 데이터 출처: [Open Beauty Facts](https://world.openbeautyfacts.org/) ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)). 제품명 번역 및 분류를 추가함.

아래 두 파일은 Open Beauty Facts 데이터베이스를 고쳐 만든 파생 데이터베이스이며, **Open Database License(ODbL) 1.0**으로 공개합니다.
개별 내용은 원본과 같이 [Database Contents License(DbCL) 1.0](https://opendatacommons.org/licenses/dbcl/1-0/)을 따릅니다.

*These two files are derivative databases of Open Beauty Facts, made available under the Open Database License (ODbL) 1.0. Changes: translated product and brand names, added app categories.*

| 파일 | 내용 | 제품 수 |
| --- | --- | ---: |
| [`open_beauty_facts.xlsx`](open_beauty_facts.xlsx) | 수집한 데이터에 영어·한글 번역을 더한 자료 | 2,677 |
| [`open_beauty_facts_classified.csv`](open_beauty_facts_classified.csv) | 위 자료를 정리하고 카테고리 분류를 더한 자료 (앱 DB `obf_products`와 같은 내용) | 2,665 |

수집일: 2026-12-16

## 원본에서 바꾼 내용

- 제품명과 브랜드의 영어·한글 번역을 추가했습니다. 번역명은 국내 정식 판매명과 다를 수 있습니다.
- 비어 있던 제품명과 브랜드 일부를 보완했습니다. 보완한 제품은 비고(`note`)에 적었습니다.
- CSV에서는 브랜드가 없는 12개를 제외하고, 제품명에서 용량(예: 100ml)을 뺐습니다.
- CSV에는 영어 제품명의 키워드로 정한 앱 카테고리(`category`)와 화장품 여부(`is_cosmetic`)를 추가했습니다.

## 제품 수가 다른 이유

- **2,677개:** 수집한 전체
- **2,665개:** 전체에서 브랜드가 없는 12개를 뺀 수 (CSV, 앱 DB)
- **2,655개:** 전체에서 개봉 후 사용기간이 숫자로 적히지 않은 22개를 뺀 수 (앱 가이드의 통계)

## CSV 필드

| 필드 | 설명 |
| --- | --- |
| `barcode` | 바코드. 앞자리 0이 있으므로 엑셀에서는 텍스트로 불러오세요 |
| `name_original`, `name_en`, `name_ko` | 제품명 (원문, 영어, 한글) |
| `brand_original`, `brand_en`, `brand_ko` | 브랜드 (원문, 영어, 한글) |
| `pao_months` | 개봉 후 사용기간(개월). `0`은 개봉 후 보관 불가, 빈칸은 표시 없음 또는 입력 오류 |
| `category` | 앱 카테고리 |
| `is_cosmetic` | 화장품 여부. 치약·가글 등 구강용품은 `false` |
| `note` | 비고 |
| `product_url` | Open Beauty Facts 제품 페이지 |

## 적용 범위

이 라이선스 안내는 위 두 파일에만 적용됩니다. 앱 코드, 디자인, `cosmetics_pao_evidence.csv` 등 다른 파일에는 적용되지 않습니다.
사용자가 등록한 제품과 계정 정보, 제품 사진은 들어 있지 않습니다.
