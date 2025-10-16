package gr.auction.eauction.category;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CategoryGroupingService {

    private final CategoryRepository categories;

    // Rules with keywords (case-insensitive)
    private static final Map<TopCategory, String[]> RULES = Map.ofEntries(
        Map.entry(TopCategory.ELECTRONICS, new String[]{
            "electronics","computer","laptop","pc","monitor","printer","scanner","camera","digital",
            "phone","cell","wireless","gps","audio","video","tv","television","console","nintendo",
            "playstation","xbox","gamecube","headset","speaker","subwoofer","router","network","modem"
        }),
        Map.entry(TopCategory.FASHION, new String[]{
            "clothing","clothes","apparel","fashion","jacket","coat","jeans","pants","dress","gown",
            "skirts","tops","t-shirts","underwear","lingerie","sweater","blazer","shoes","heels",
            "sneakers","boots","bags","handbags","purses","belts","hats","gloves"
        }),
        Map.entry(TopCategory.HOME_GARDEN, new String[]{
            "home","housewares","kitchen","cookware","coffee","tableware","bedding","linens",
            "furniture","lighting","lamp","decor","garden","lawn","tools","storage","appliance",
            "pyrex","pfaltzgraff","pottery & glass","pottery","china"
        }),
        Map.entry(TopCategory.COLLECTIBLES_ART, new String[]{
            "collectible","collectibles","antique","vintage","memorabilia","autograph","stamps",
            "coins","dolls","figurines","postcards","ephemera","posters","prints","art","painting",
            "comic strip art","norman rockwell","royal doulton","franklin mint","radko","kinkade"
        }),
        Map.entry(TopCategory.TOYS_HOBBIES, new String[]{
            "toys","toy","action figure","lego","board","puzzle","diecast","model","train","rc",
            "hobbies","model kits","dragonball","barbie","hot wheels"
        }),
        Map.entry(TopCategory.SPORTS_OUTDOORS, new String[]{
            "sport","sports","golf","basketball","baseball","football","hockey","tennis","running",
            "athletic","athletic shoes","outdoors","fishing","hunting"
        }),
        Map.entry(TopCategory.MOTORS, new String[]{
            "motors","automotive","auto","car","truck","motorcycle","parts","tires","alfa romeo",
            "license plates","automobilia"
        }),
        Map.entry(TopCategory.HEALTH_BEAUTY, new String[]{
            "health","beauty","fragrances","perfume","makeup","cosmetics","hair","body care",
            "nail","bath","shampoo","conditioner","lip","mascara","eyeliner"
        }),
        Map.entry(TopCategory.MEDIA, new String[]{
            "books","book","magazines","magazine","comics","records","cds","cd","vinyl","dvd",
            "movie","movies","film","soundtrack","vhs","classical","rock","reggae"
        }),
        Map.entry(TopCategory.JEWELRY_WATCHES, new String[]{
            "jewelry","jewellery","ring","rings","necklace","bracelet","earrings","pendant",
            "gemstone","gold","silver","watch","wristwatch","tag heuer","swarovski"
        }),
        Map.entry(TopCategory.BABY_KIDS, new String[]{
            "baby","infant","toddler","kids","girls","boys","6-12 months","0-3 months","3-6 months",
            "12-24 months","toddlers","outfits & sets"
        }),
        Map.entry(TopCategory.BUSINESS_INDUSTRIAL, new String[]{
            "business","office","industrial","tools, gear","project management","copiers","printers & supplies"
        })
    );

    // If no keyword matches, we put in OTHER
    private static TopCategory resolveByKeywords(String nameLower) {
        for (var e : RULES.entrySet()) {
            for (String kw : e.getValue()) {
                if (nameLower.contains(kw)) return e.getKey();
            }
        }
        return TopCategory.OTHER;
    }

    public Map<TopCategory, List<String>> computeGroups() {
        var all = categories.findAll();
        return all.stream()
            .collect(Collectors.groupingBy(
                c -> resolveByKeywords(c.getName().toLowerCase(Locale.ROOT)),
                Collectors.mapping(c -> c.getName(), Collectors.toList())
            ));
    }

    public List<String> childrenOf(TopCategory top) {
        return computeGroups().getOrDefault(top, List.of());
    }

    public List<String> childrenOfLabel(String labelOrEnum) {
        // accepts "Electronics" or "ELECTRONICS"
        for (TopCategory t : TopCategory.values()) {
            if (t.name().equalsIgnoreCase(labelOrEnum) || t.getLabel().equalsIgnoreCase(labelOrEnum)) {
                return childrenOf(t);
            }
        }
        return List.of();
    }

    public List<Map<String,Object>> topsSummary() {
        var groups = computeGroups();
        return Arrays.stream(TopCategory.values())
            .map(t -> Map.<String,Object>of(
                "key", t.name(),
                "label", t.getLabel(),
                "count", groups.getOrDefault(t, List.of()).size()
            )).toList();
    }
}
