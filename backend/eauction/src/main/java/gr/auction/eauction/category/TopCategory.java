package gr.auction.eauction.category;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

@RequiredArgsConstructor
@Getter
public enum TopCategory {
    ELECTRONICS("Electronics"),
    FASHION("Fashion"),
    HOME_GARDEN("Home & Garden"),
    COLLECTIBLES_ART("Collectibles & Art"),
    TOYS_HOBBIES("Toys & Hobbies"),
    SPORTS_OUTDOORS("Sports & Outdoors"),
    MOTORS("Motors"),
    HEALTH_BEAUTY("Health & Beauty"),
    MEDIA("Books, Movies & Music"),
    JEWELRY_WATCHES("Jewelry & Watches"),
    BABY_KIDS("Baby & Kids"),
    BUSINESS_INDUSTRIAL("Business & Industrial"),
    OTHER("Other");

    private final String label;
}
