from django.db import migrations, models


def populate(apps, schema_editor):
    Hub = apps.get_model("market", "Hub")
    for name in ["Lot", "Order"]:
        model = apps.get_model("market", name)
        for r in model.objects.filter(slot=None).iterator():
            slot, _ = Hub.objects.get_or_create(
                district=r.district, area=r.hub, pickup_at=r.pickup_at
            )
            model.objects.filter(pk=r.pk).update(slot=slot)


class Migration(migrations.Migration):
    dependencies = [("market", "0002_trading")]
    operations = [migrations.RunPython(populate, migrations.RunPython.noop)] + [
        migrations.AlterField(
            model_name=name,
            name="slot",
            field=models.ForeignKey(on_delete=models.PROTECT, to="market.hub"),
        )
        for name in ["lot", "order"]
    ]
