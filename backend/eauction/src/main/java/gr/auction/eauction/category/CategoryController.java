package gr.auction.eauction.category;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/categories")
public class CategoryController {

    private final CategoryRepository categories;
    private final CategoryGroupingService grouping;

    public record CategoryDto(Integer id, String name) {}

    // list all categories
    @GetMapping
    public List<CategoryDto> listAll() {
        return categories.findAll().stream().map(c -> new CategoryDto(c.getId(), c.getName())).toList();
    }

    // Basic categories (label + count of subcategories)
    @GetMapping("/top")
    public List<Map<String,Object>> topCategories() {
        return grouping.topsSummary(); // [{key, label, count}, ...]
    }

    //Subcategories of a top-level category
    @GetMapping("/top/{top}/children")
    public List<String> topChildren(@PathVariable String top) {
        return grouping.childrenOfLabel(top);
    }
}
