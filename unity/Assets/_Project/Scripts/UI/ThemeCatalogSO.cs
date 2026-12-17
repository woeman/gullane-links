using System.Collections.Generic;
using UnityEngine;

namespace GullaneLinks.UI
{
    [CreateAssetMenu(fileName = "ThemeCatalog", menuName = "Gullane Links/Theme Catalog")]
    public sealed class ThemeCatalogSO : ScriptableObject
    {
        public List<ThemeProfileSO> themes = new List<ThemeProfileSO>();
        public string defaultThemeId = "watercolour";

        public ThemeProfileSO GetById(string id)
        {
            if (themes == null || themes.Count == 0) return null;
            if (!string.IsNullOrEmpty(id))
            {
                for (int i = 0; i < themes.Count; i++)
                {
                    if (themes[i] != null && themes[i].themeId == id) return themes[i];
                }
            }
            return themes[0];
        }
    }
}
