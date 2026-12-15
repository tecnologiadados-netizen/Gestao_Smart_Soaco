/* Normaliza valorUnitario de entrada Nomus quando a qtde já está na UM do
   estoque/pedido e o preço ainda na UM da NF (ex.: TN→KG).
   Depende de: ide (itemdocumentoestoque), umi (UM do item), ump (UM do produto).
   Placeholder: {{VALOR_UNITARIO_ENTRADA}} */
Case
  When (
    Case
      When Coalesce(ide.qtdeConversaoPrincipal, 0) > 0
        And Coalesce(ide.qtdeConversaoSecundaria, 0) > 0
      Then ide.qtdeConversaoPrincipal / ide.qtdeConversaoSecundaria
      When Coalesce(ide.qtdeInformada, 0) > 0 And Coalesce(ide.qtde, 0) > 0
      Then ide.qtde / ide.qtdeInformada
      Else Null
    End
  ) > 1.01
  And Coalesce(ide.qtdeInformada, 0) > 0
  And Abs(ide.valorUnitario * ide.qtdeInformada - Coalesce(ide.valorTotal, 0))
      <= Abs(ide.valorUnitario * ide.qtde - Coalesce(ide.valorTotal, 0))
  Then ide.valorUnitario / (
    Case
      When Coalesce(ide.qtdeConversaoPrincipal, 0) > 0
        And Coalesce(ide.qtdeConversaoSecundaria, 0) > 0
      Then ide.qtdeConversaoPrincipal / ide.qtdeConversaoSecundaria
      Else ide.qtde / ide.qtdeInformada
    End
  )
  When Lower(Coalesce(umi.nome, '')) In ('t', 'ton', 'tonelada', 'toneladas')
    And Lower(Coalesce(ump.nome, '')) In ('kg', 'kgs', 'quilo', 'quilos', 'quilograma',
      'quilogramas', 'kilograma', 'kilogramas')
  Then ide.valorUnitario / 1000
  Else ide.valorUnitario
End
