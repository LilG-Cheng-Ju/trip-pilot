"""Curated bilingual built-in checklist presets for fast pre-trip reuse."""

from dataclasses import dataclass

from app.models.enums import ChecklistGroup
from app.schemas.checklist import ChecklistListEntry, ChecklistPresetResponse


@dataclass(frozen=True)
class PresetItemDef:
    group: ChecklistGroup
    zh_tw: str
    en: str


@dataclass(frozen=True)
class PresetDef:
    id: str
    name_zh_tw: str
    name_en: str
    desc_zh_tw: str
    desc_en: str
    items: tuple[PresetItemDef, ...]


_P = ChecklistGroup.PACKING
_T = ChecklistGroup.TODO

_BUILTIN_PRESETS: tuple[PresetDef, ...] = (
    PresetDef(
        id="essentials",
        name_zh_tw="基礎必備",
        name_en="Travel Essentials",
        desc_zh_tw="每次出門都會帶上的充電線材與個人隨身物品",
        desc_en="Chargers, power, laundry bag, and everyday carry basics",
        items=(
            PresetItemDef(_P, "手機充電線與快充頭", "Phone charger & cable"),
            PresetItemDef(_P, "行動電源（手提隨身）", "Power bank (carry-on)"),
            PresetItemDef(_P, "髒衣袋與分裝收納袋", "Laundry bag & packing cubes"),
            PresetItemDef(_P, "個人常備藥與 OK 繃", "Personal meds & bandages"),
            PresetItemDef(_P, "盥洗包與防曬乳", "Toiletries & sunscreen"),
            PresetItemDef(_T, "確認天氣預報調整穿著", "Check weather forecast"),
        ),
    ),
    PresetDef(
        id="international",
        name_zh_tw="出國證件與行前",
        name_en="International Basics",
        desc_zh_tw="護照效期、轉接頭、網路與金融準備",
        desc_en="Passport, adapter, eSIM, travel insurance, and FX",
        items=(
            PresetItemDef(
                _T, "確認護照效期超過 6 個月", "Verify 6-mo passport validity"
            ),
            PresetItemDef(_T, "確認入境簽證或電子申報", "Verify visa / entry form"),
            PresetItemDef(_T, "購買目的地上網 eSIM 或漫遊", "Buy eSIM / roaming plan"),
            PresetItemDef(_T, "投保旅平險與不便險", "Purchase travel insurance"),
            PresetItemDef(
                _T, "兌換當地現金與開啟海外刷卡", "Exchange cash & enable FX card"
            ),
            PresetItemDef(_T, "起飛前完成線上報到選位", "Complete online check-in"),
            PresetItemDef(_P, "護照與備份證件影本", "Passport & backup ID copies"),
            PresetItemDef(_P, "萬用電源轉接頭", "Universal travel power adapter"),
            PresetItemDef(_P, "信用卡（含實體與手機錢包）", "Physical & mobile cards"),
        ),
    ),
    PresetDef(
        id="winter",
        name_zh_tw="冬季與高海拔",
        name_en="Winter & Cold Weather",
        desc_zh_tw="洋蔥式保暖衣物與乾燥氣候護膚小物",
        desc_en="Thermal layers, cold-weather accessories, and moisturizer",
        items=(
            PresetItemDef(_P, "防風防水外套", "Windproof outer jacket"),
            PresetItemDef(_P, "發熱衣與中層保暖衣", "Thermal base & mid layers"),
            PresetItemDef(_P, "圍巾、毛帽與觸控手套", "Scarf, beanie & gloves"),
            PresetItemDef(_P, "護唇膏與保濕乳液", "Lip balm & moisturizer"),
            PresetItemDef(_P, "暖暖包", "Hand warmers"),
        ),
    ),
    PresetDef(
        id="outdoor",
        name_zh_tw="海島與戶外",
        name_en="Beach & Outdoors",
        desc_zh_tw="戲水防曬、防水收納與好走的裝備",
        desc_en="Sun protection, waterproof gear, and walking comfort",
        items=(
            PresetItemDef(_P, "太陽眼鏡與遮陽帽", "Sunglasses & sun hat"),
            PresetItemDef(_P, "手機防水袋", "Waterproof phone pouch"),
            PresetItemDef(_P, "泳衣與快乾毛巾", "Swimwear & quick-dry towel"),
            PresetItemDef(_P, "輕便拖鞋或涼鞋", "Sandals / flip-flops"),
            PresetItemDef(_P, "防蚊液", "Insect repellent"),
        ),
    ),
)

_PRESETS_BY_ID: dict[str, PresetDef] = {p.id: p for p in _BUILTIN_PRESETS}


def list_builtin_presets(lang: str = "zh-TW") -> list[ChecklistPresetResponse]:
    """Return built-in checklist presets localized to zh-TW or en."""
    is_en = lang.strip().lower().startswith("en")
    return [
        ChecklistPresetResponse(
            id=preset.id,
            name=preset.name_en if is_en else preset.name_zh_tw,
            description=preset.desc_en if is_en else preset.desc_zh_tw,
            items=[
                ChecklistListEntry(
                    title=item.en if is_en else item.zh_tw,
                    group=item.group,
                )
                for item in preset.items
            ],
        )
        for preset in _BUILTIN_PRESETS
    ]


def get_builtin_preset_entries(
    preset_id: str, lang: str = "zh-TW"
) -> list[ChecklistListEntry] | None:
    """Resolve entries for a built-in preset ID, or None if unknown."""
    preset = _PRESETS_BY_ID.get(preset_id)
    if preset is None:
        return None
    is_en = lang.strip().lower().startswith("en")
    return [
        ChecklistListEntry(
            title=item.en if is_en else item.zh_tw,
            group=item.group,
        )
        for item in preset.items
    ]
