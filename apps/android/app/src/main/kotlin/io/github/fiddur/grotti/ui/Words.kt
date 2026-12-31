package io.github.fiddur.grotti.ui

import android.icu.text.ListFormatter
import android.icu.text.PluralRules
import android.text.format.DateFormat
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import io.github.fiddur.grotti.R
import io.github.fiddur.grotti.api.models.Author
import io.github.fiddur.grotti.api.models.Deed
import io.github.fiddur.grotti.api.models.Label
import io.github.fiddur.grotti.api.models.Lang
import io.github.fiddur.grotti.api.models.Measures
import io.github.fiddur.grotti.api.models.Section
import io.github.fiddur.grotti.api.models.StockLevel
import io.github.fiddur.grotti.core.AboutList
import io.github.fiddur.grotti.core.Between
import io.github.fiddur.grotti.core.DoneTo
import io.github.fiddur.grotti.core.Figures
import io.github.fiddur.grotti.core.HowOften
import io.github.fiddur.grotti.core.InPantry
import io.github.fiddur.grotti.core.KeptBetween
import io.github.fiddur.grotti.core.LastChanged
import io.github.fiddur.grotti.core.Showing
import io.github.fiddur.grotti.core.ShownList
import io.github.fiddur.grotti.core.actingThrough
import io.github.fiddur.grotti.core.instantOf
import io.github.fiddur.grotti.core.isSamePersonAs
import io.github.fiddur.grotti.core.labelsIn
import io.github.fiddur.grotti.core.langNamed
import io.github.fiddur.grotti.core.language
import io.github.fiddur.grotti.core.lastChanged
import io.github.fiddur.grotti.core.sectionsIn
import io.github.fiddur.grotti.core.showQuantities
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

@Composable
fun showing(measures: Measures?): Showing {
    val tag = stringResource(R.string.language_tag)

    return remember(tag, measures) { showingIn(tag, measures ?: Measures.KITCHEN) }
}

@Composable
fun shownSections(sections: List<Section>, listLang: Lang? = null): List<Section> =
    sectionsIn(listLang ?: langNamed(stringResource(R.string.language_tag)), sections)

@Composable
fun shownLabels(shown: ShownList): List<Label> =
    labelsIn(shown.list.language ?: langNamed(stringResource(R.string.language_tag)), shown.labels)

/** Half a bottle is one bottle in a language that only tells one from many. */
private fun showingIn(tag: String, measures: Measures): Showing {
    val rules = PluralRules.forLocale(Locale.forLanguageTag(tag))
    val isOneOrOther = rules.keywords == setOf("one", "other")

    return Showing(langNamed(tag), measures) { rules.select(if (isOneOrOther && it > 0 && it < 1) 1.0 else it) }
}

/** English as it is written in Britain, with the day before the month. */
@Composable
private fun locale(): Locale = Locale.forLanguageTag(stringResource(R.string.language_tag).let { if (it == "en") "en-GB" else it })

/** Such as "the fridge, the freezer and the cellar". */
@Composable
fun together(names: List<String>): String = ListFormatter.getInstance(locale()).format(names)

/** What [lang] is called, in the language of the app. */
@Composable
fun languageName(lang: Lang): String = Locale.forLanguageTag(lang.value).getDisplayLanguage(locale())

@Composable
fun languageOptions(langs: List<Lang>): List<Pair<String, String>> {
    val locale = locale()

    return langs.map { lang -> lang.value to languageName(lang).replaceFirstChar { it.titlecase(locale) } }
}

@Composable
private fun inWords(day: LocalDate, format: DateTimeFormatter): String = day.format(format.withLocale(locale()))

@Composable
fun dayText(day: LocalDate): String = inWords(day, DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG))

/** The time of today and yesterday, and the day of what was before that. */
@Composable
fun momentText(at: Instant, now: Instant): String {
    val zone = ZoneId.systemDefault()
    val time = at.atZone(zone).format(DateTimeFormatter.ofPattern("HH:mm"))

    return when (val day = lastChanged(at.toString(), now, zone)) {
        LastChanged.Today -> time
        LastChanged.Yesterday -> stringResource(R.string.yesterday_at, time)
        is LastChanged.On -> dayText(day.day)
    }
}

@Composable
fun momentText(at: String, now: Instant): String = momentText(instantOf(at), now)

/** Such as 27 Dec, with the year only when it is another. */
@Composable
private fun shortDay(day: LocalDate, now: Instant): String {
    val locale = locale()
    val isThisYear = day.year == now.atZone(ZoneId.systemDefault()).year
    val pattern = DateFormat.getBestDateTimePattern(locale, if (isThisYear) "dMMM" else "dMMMy")

    return inWords(day, DateTimeFormatter.ofPattern(pattern))
}

/** As short as it can be, for a row on a phone. */
@Composable
fun shortMoment(at: String, now: Instant): String = when (val day = lastChanged(at, now, ZoneId.systemDefault())) {
    LastChanged.Today -> clockText(at)
    LastChanged.Yesterday -> stringResource(R.string.yesterday_short)
    is LastChanged.On -> shortDay(day.day, now)
}

@Composable
fun textOf(about: AboutList, now: Instant): String? = when (about) {
    is AboutList.Shopping ->
        about.other?.let { stringResource(R.string.shopping_too, it) } ?: stringResource(R.string.shopping)

    is AboutList.ShoppingNow -> stringResource(R.string.is_shopping, about.name)

    is AboutList.TickingNow -> stringResource(R.string.ticking_now, about.name)

    is AboutList.HereNow -> about.names.let { names ->
        if (names.size == 1) {
            stringResource(R.string.here_too, names[0])
        } else {
            pluralStringResource(R.plurals.here_too_many, names.size - 1, names[0], names.size - 1)
        }
    }

    is AboutList.ToLookAt -> pluralStringResource(R.plurals.needs_look, about.count, about.count)

    AboutList.NobodyElse -> stringResource(R.string.nobody_else)

    is AboutList.Others -> about.names.let { names ->
        when (names.size) {
            1 -> stringResource(R.string.one_too, names[0])
            2 -> stringResource(R.string.two_too, names[0], names[1])
            else -> pluralStringResource(R.plurals.many_too, names.size - 1, names[0], names.size - 1)
        }
    }

    is AboutList.Changed -> changedText(lastChanged(about.at, now, ZoneId.systemDefault()))

    AboutList.Nothing -> null
}

/** What fits beside the name of a list on a phone. */
@Composable
fun shortTextOf(about: AboutList, now: Instant): String? {
    val changed = (about as? AboutList.Changed)?.let { lastChanged(it.at, now, ZoneId.systemDefault()) }

    return when {
        about is AboutList.ShoppingNow -> stringResource(R.string.is_shopping_short, about.name)
        about is AboutList.TickingNow -> stringResource(R.string.ticking_short, about.name)
        changed is LastChanged.On && !changed.isThisWeek -> stringResource(R.string.changed_on_date, shortDay(changed.day, now))
        else -> textOf(about, now)
    }
}

@Composable
private fun changedText(changed: LastChanged): String = when (changed) {
    LastChanged.Today -> stringResource(R.string.changed_today)

    LastChanged.Yesterday -> stringResource(R.string.changed_yesterday)

    is LastChanged.On ->
        if (changed.isThisWeek) {
            stringResource(R.string.changed_on_day, inWords(changed.day, DateTimeFormatter.ofPattern("EEEE")))
        } else {
            stringResource(R.string.changed_on_date, dayText(changed.day))
        }
}

@Composable
fun textOf(howOften: HowOften): String = when (howOften) {
    HowOften.EveryDay -> stringResource(R.string.every_day)
    HowOften.EveryOtherDay -> stringResource(R.string.every_other_day)
    is HowOften.Days -> pluralStringResource(R.plurals.every_days, howOften.count, howOften.count)
    HowOften.EveryWeek -> stringResource(R.string.every_week)
    HowOften.EveryOtherWeek -> stringResource(R.string.every_other_week)
    is HowOften.Weeks -> pluralStringResource(R.plurals.every_weeks, howOften.count, howOften.count)
}

@Composable
private fun nameOf(one: Between): String {
    val name = (one as? Between.Other)?.name ?: return stringResource(R.string.someone)

    return throughApp(name, one.through)
}

@Composable
fun throughApp(name: String, app: String?): String =
    if (app == null) name else stringResource(R.string.through_app, name, app)

@Composable
fun nameOf(by: Author): String = throughApp(by.name, by.actingThrough)

@Composable
fun textOf(figures: Figures, reasons: List<String>, showing: Showing): String {
    val (needed, home, bought) = figures
    val neededText = when {
        needed.isNotEmpty() -> stringResource(R.string.needed_amount, showQuantities(needed, showing))
        reasons.isNotEmpty() -> reasons.joinToString()
        else -> stringResource(R.string.needed_plain)
    }
    val boughtText = when {
        bought == null -> null
        bought.isEmpty() -> stringResource(R.string.bought_plain)
        else -> stringResource(R.string.bought_amount, showQuantities(bought, showing))
    }

    return listOfNotNull(neededText, home?.let { textOf(it, showing) }, boughtText).joinToString()
}

@Composable
private fun textOf(home: InPantry, showing: Showing): String = when (home) {
    InPantry.Missing -> stringResource(R.string.missing_at_home)

    is InPantry.There -> when {
        home.atHome.hasAmount -> stringResource(R.string.at_home, textOf(home.atHome, showing))
        home.isNotCounted -> stringResource(R.string.not_counted_at_home)
        home.atHome.level == StockLevel.PLENTY -> stringResource(R.string.plenty_at_home)
        home.atHome.level == StockLevel.OUT -> stringResource(R.string.not_at_home)
        else -> stringResource(R.string.some_at_home)
    }
}

@Composable
fun textOf(kept: KeptBetween): String = when {
    kept.remover == Between.Me -> stringResource(R.string.removed_by_you_changed_by, nameOf(kept.changer))

    kept.changer == Between.Me -> stringResource(R.string.removed_by_changed_by_you, nameOf(kept.remover))

    else -> stringResource(R.string.removed_by_changed_by, nameOf(kept.remover), nameOf(kept.changer))
}

@Composable
fun whoIs(by: Author, me: Author?): String =
    if (me != null && by.isSamePersonAs(me)) stringResource(R.string.you_name) else nameOf(by)

@Composable
fun textOf(done: DoneTo, name: String, me: Author?, showing: Showing): String {
    val who = whoIs(done.by, me)
    val amount = done.amount?.let { showQuantities(listOf(it), showing) }

    return when (done.did) {
        Deed.REMOVED -> stringResource(R.string.did_removed, who, name)

        Deed.CLEARED -> stringResource(R.string.did_cleared, who, name)

        Deed.PUT_AWAY -> stringResource(R.string.did_put_away, who, name)

        Deed.AMOUNT ->
            if (amount == null) stringResource(R.string.did_no_amount, who) else stringResource(R.string.did_amount, who, amount)

        Deed.ADDED ->
            if (amount == null) stringResource(R.string.did_added_plain, who) else stringResource(R.string.did_added, who, amount)

        Deed.DETAILS -> stringResource(R.string.did_details, who)

        Deed.TICKED -> stringResource(R.string.did_ticked, who, name)

        Deed.UNTICKED -> stringResource(R.string.did_unticked, who)

        Deed.COMMENTED ->
            done.text?.let { stringResource(R.string.did_commented, who, it) } ?: stringResource(R.string.did_commented_gone, who)

        Deed.KEPT -> stringResource(R.string.did_kept, who, name)

        Deed.NEEDS -> stringResource(if (done.isRemoval) R.string.did_need_no_more else R.string.did_need, who, name)

        else -> stringResource(R.string.did_other, who, name)
    }
}

private val A_WHILE = Duration.ofMinutes(10)

/** As precise as it is worth. [isInside] when it stands inside a sentence. */
@Composable
fun sinceText(at: String, now: Instant, isInside: Boolean = false): String {
    val then = instantOf(at)
    val zone = ZoneId.systemDefault()
    val day = then.atZone(zone).toLocalDate()

    return when {
        Duration.between(then, now) < A_WHILE -> stringResource(if (isInside) R.string.just_now_inside else R.string.just_now)

        day == now.atZone(zone).toLocalDate() ->
            stringResource(if (isInside) R.string.today_at_inside else R.string.today_at, clockText(at))

        else -> dayText(day)
    }
}

fun clockText(at: String): String =
    instantOf(at).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm"))
